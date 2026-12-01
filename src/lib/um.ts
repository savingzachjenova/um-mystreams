import {
  DASHBOARD_PAGES,
  extractApiPaths,
  extractGraphqlQueries,
  extractJsonBlobs,
  extractScriptSrcs,
  extractWebpackChunks,
  isSafeApiPath,
  isSafeScriptPath,
  rankApiPaths,
  substituteArtist,
} from "./discover";
import { normalizeCatalog } from "./normalize";
import type { Catalog } from "./types";

const UM_ORIGIN = "https://unitedmasters.com";
const GRAPHQL_URL = "https://apollo.unitedmasters.com/production/graphql";

const MAX_SCRIPTS = 18;
const MAX_API_CALLS = 14;
const MAX_SCRIPT_BYTES = 1_500_000;
const MAX_JSON_BYTES = 2_000_000;

export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogError";
  }
}

type Artist = { id: string; name: string | null };

/**
 * Read the signed-in artist's release stream counts from UnitedMasters.
 * The session value is sent only as a Cookie header to UnitedMasters and is never logged.
 */
export async function pullCatalog(session: string): Promise<Catalog> {
  const jar = new Map<string, string>([["session", session]]);
  const artist = await loadArtist(jar);
  const warnings: string[] = [];
  const tried: string[] = ["/api/v2/artists/me"];
  const blobs: unknown[] = [];
  const scriptQueue: string[] = [];
  const seenScripts = new Set<string>();

  for (const page of DASHBOARD_PAGES) {
    tried.push(page);
    const body = await getText(page, jar);
    if (!body) continue;
    blobs.push(...extractJsonBlobs(body));
    for (const src of extractScriptSrcs(body)) enqueueScript(src, scriptQueue, seenScripts);
  }

  if (scriptQueue.length === 0) {
    enqueueScript("/dist/public/user/bundle.js", scriptQueue, seenScripts);
    enqueueScript("/dist/public/app/bundle.js", scriptQueue, seenScripts);
  }

  const scripts: string[] = [];
  let scriptCount = 0;
  while (scriptQueue.length > 0 && scriptCount < MAX_SCRIPTS) {
    const path = scriptQueue.shift();
    if (!path || !isSafeScriptPath(path)) continue;
    const body = await getText(path, jar, MAX_SCRIPT_BYTES);
    if (!body) continue;
    scripts.push(body);
    scriptCount += 1;
    for (const chunk of extractWebpackChunks(body, path)) {
      enqueueScript(chunk, scriptQueue, seenScripts);
    }
    for (const src of extractScriptSrcs(body)) enqueueScript(src, scriptQueue, seenScripts);
  }

  const paths = new Set<string>();
  const queries: string[] = [];
  for (const source of scripts) {
    for (const path of extractApiPaths(source)) {
      const filled = substituteArtist(path, artist.id);
      if (isSafeApiPath(filled)) paths.add(filled);
    }
    queries.push(...extractGraphqlQueries(source));
  }

  const ranked = rankApiPaths([...paths]).filter((path) => path !== "/api/v2/artists/me");
  let calls = 0;
  for (const path of ranked) {
    if (calls >= MAX_API_CALLS) break;
    calls += 1;
    tried.push(path.split("?")[0]);
    const body = await getText(path, jar, MAX_JSON_BYTES);
    if (!body) {
      warnings.push(`No data from ${path.split("?")[0]}`);
      continue;
    }
    blobs.push(...extractJsonBlobs(body));
  }

  for (const query of queries.slice(0, 6)) {
    tried.push(operationName(query));
    const data = await runQuery(jar, query, artist.id);
    if (data) blobs.push(data);
    else warnings.push(`Query ${operationName(query)} returned no rows`);
  }

  const releases = normalizeCatalog(blobs);
  const artistName = artist.name;
  return {
    source: "unitedmasters",
    artistName,
    releases,
    fetchedAt: new Date().toISOString(),
    tried: [...new Set(tried)],
    warnings: warnings.slice(0, 8),
    note: releases.length
      ? "Counts are the ones UnitedMasters shows for this account. Apple Music, Spotify, and YouTube report on about a 2–3 day delay, and streams from before a release was delivered through UnitedMasters are not included."
      : `Signed in${artistName ? ` as ${artistName}` : ""}, but the account pages did not include per-release stream rows. Paste the Insights response below, or a Wallet CSV.`,
  };
}

function enqueueScript(path: string, queue: string[], seen: Set<string>) {
  if (!isSafeScriptPath(path) || seen.has(path)) return;
  seen.add(path);
  queue.push(path);
}

async function loadArtist(jar: Map<string, string>): Promise<Artist> {
  const response = await umFetch("/api/v2/artists/me", jar);
  if (!response) {
    throw new CatalogError("Could not reach UnitedMasters. Try the pull again in a moment.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new CatalogError(
      "UnitedMasters didn't accept that session. Log in again, then copy a fresh session cookie.",
    );
  }
  if (!response.ok) {
    throw new CatalogError("UnitedMasters didn't return the artist profile for that session.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(await response.text());
  } catch {
    throw new CatalogError("UnitedMasters returned an artist profile that wasn't readable.");
  }
  const record = unwrapRecord(payload);
  const id = readId(record);
  if (!id) {
    throw new CatalogError("UnitedMasters accepted the session, but the artist profile had no id.");
  }
  return { id, name: readName(record) };
}

async function getText(
  path: string,
  jar: Map<string, string>,
  maxBytes = MAX_JSON_BYTES,
): Promise<string | null> {
  let current = path;
  for (let hop = 0; hop < 2; hop++) {
    const response = await umFetch(current, jar);
    if (!response) return null;
    if (response.status >= 300 && response.status < 400) {
      const next = safeRedirect(response.headers.get("location"));
      if (!next) return null;
      current = next;
      continue;
    }
    if (!response.ok) return null;
    const length = Number(response.headers.get("content-length") ?? "0");
    if (length > maxBytes) return null;
    const text = await response.text();
    if (text.length > maxBytes) return null;
    return text;
  }
  return null;
}

async function runQuery(
  jar: Map<string, string>,
  query: string,
  artistId: string,
): Promise<unknown | null> {
  if (/\bmutation\b|\bsubscription\b/i.test(query) || query.length > 20_000) return null;
  const variables: Record<string, string> = {};
  if (/\$artistId\b/.test(query)) variables.artistId = artistId;
  if (/\$artist_id\b/.test(query)) variables.artist_id = artistId;
  if (/\$id\b/.test(query) && Object.keys(variables).length === 0) variables.id = artistId;
  let response: Response;
  try {
    response = await fetch(GRAPHQL_URL, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        cookie: cookieHeader(jar),
        origin: UM_ORIGIN,
        referer: `${UM_ORIGIN}/`,
        "x-csrf-protect": "1",
        "x-requested-with": "XMLHttpRequest",
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  try {
    const body = (await response.json()) as { data?: unknown; errors?: unknown };
    if (body.errors && !body.data) return null;
    return body.data ?? null;
  } catch {
    return null;
  }
}

async function umFetch(path: string, jar: Map<string, string>): Promise<Response | null> {
  if (!isSameOriginPath(path)) return null;
  const url = new URL(path, UM_ORIGIN);
  if (url.origin !== UM_ORIGIN) return null;
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
      headers: {
        accept: "application/json, text/html;q=0.9, */*;q=0.8",
        cookie: cookieHeader(jar),
        origin: UM_ORIGIN,
        referer: `${UM_ORIGIN}/`,
        "x-csrf-protect": "1",
        "x-requested-with": "XMLHttpRequest",
      },
    });
    if (response.ok) absorbCookies(response, jar);
    return response;
  } catch {
    return null;
  }
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function absorbCookies(response: Response, jar: Map<string, string>) {
  const lines =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  for (const line of lines) {
    const pair = line.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) continue;
    if (!/^[A-Za-z0-9._~+/-]{1,4000}$/.test(value)) continue;
    if (name === "session") continue;
    jar.set(name, value);
  }
}

function safeRedirect(location: string | null): string | null {
  if (!location || /login/i.test(location)) return null;
  try {
    const url = new URL(location, UM_ORIGIN);
    if (url.origin !== UM_ORIGIN) return null;
    const path = `${url.pathname}${url.search}`;
    if (!isSameOriginPath(path)) return null;
    return path;
  } catch {
    return null;
  }
}

function isSameOriginPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("..") && !/[\s\r\n\\]/.test(path);
}

function unwrapRecord(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  for (const key of ["artist", "data", "user"]) {
    const inner = record[key];
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      const nested = inner as Record<string, unknown>;
      if ("id" in nested || "name" in nested || "artist_name" in nested) return nested;
    }
  }
  return record;
}

function readId(record: Record<string, unknown> | null): string | null {
  if (!record) return null;
  const value = record.id ?? record.artist_id ?? record.artistId;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value)) return value;
  return null;
}

function readName(record: Record<string, unknown> | null): string | null {
  if (!record) return null;
  for (const key of ["name", "display_name", "displayName", "artist_name", "artistName"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 120);
  }
  return null;
}

function operationName(query: string): string {
  const match = query.match(/\bquery\s+([A-Za-z0-9_]+)/);
  return match ? `graphql:${match[1]}` : "graphql";
}
