import type { Page } from "playwright-core";
import type { Catalog, Platform, ReleaseCount, TrackCount } from "./types.ts";

const PLATFORM: Record<string, Platform> = {
  spotify: "spotify",
  "apple music": "apple",
  youtube: "youtube",
};

type LiveRelease = {
  id: string;
  title: string;
  releaseDate: string | null;
  upc: string | null;
  type: string | null;
  tracks: TrackSeed[];
};

export type TrackSeed = {
  id: string;
  title: string | null;
  isrc: string | null;
};

type PlatformRow = {
  platform?: unknown;
  alltime_streams?: unknown;
  track_id?: unknown;
};

/** All-time Spotify, Apple Music, and YouTube counts from chart rows. */
export function countsFromPlatformRows(rows: PlatformRow[]): Record<Platform, number | null> {
  const counts: Record<Platform, number | null> = { spotify: null, apple: null, youtube: null };
  for (const row of rows) {
    if (typeof row.platform !== "string") continue;
    const platform = PLATFORM[row.platform.trim().toLowerCase()];
    if (!platform) continue;
    if (typeof row.alltime_streams !== "number" || !Number.isFinite(row.alltime_streams)) continue;
    counts[platform] = Math.max(0, Math.round(row.alltime_streams));
  }
  return counts;
}

/** Albums and EPs need the full song list, not a single project row. */
export function isMultiTrackRelease(type: string | null | undefined, trackCount = 0): boolean {
  const normalized = (type ?? "").trim().toLowerCase();
  if (trackCount > 1) return true;
  if (!normalized) return false;
  if (normalized.includes("album") || normalized === "lp" || normalized.includes(" lp")) return true;
  if (/\bep\b/.test(normalized) || normalized.includes("extended play")) return true;
  return false;
}

/**
 * Prefer the release-page track list for albums/EPs so every song gets its own chart.
 * Keep project totals by summing those song rows later.
 */
export function chooseTrackSeeds(
  releaseType: string | null | undefined,
  fromOrder: TrackSeed[],
  fromPage: TrackSeed[],
): TrackSeed[] {
  const multi = isMultiTrackRelease(releaseType, Math.max(fromOrder.length, fromPage.length));
  if (multi && fromPage.length > 0) return mergeTrackSeeds(fromPage, fromOrder);
  if (fromOrder.length > 0 && fromOrder.every((track) => Boolean(track.title))) {
    return fromOrder;
  }
  if (fromPage.length > 0) return mergeTrackSeeds(fromPage, fromOrder);
  return fromOrder;
}

function mergeTrackSeeds(primary: TrackSeed[], secondary: TrackSeed[]): TrackSeed[] {
  return primary.map((seed) => {
    const match = secondary.find((track) => track.id === seed.id);
    return {
      id: seed.id,
      title: seed.title ?? match?.title ?? null,
      isrc: seed.isrc ?? match?.isrc ?? null,
    };
  });
}

/**
 * Read all-time chart counts for every track on a live release.
 * Drafts, approved-but-unreleased, and taken-down releases are skipped.
 * Album/EP project totals are the sum of their songs.
 */
export async function readLiveCatalog(page: Page): Promise<Catalog> {
  await page.goto("https://unitedmasters.com/artist/music", {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  const account = await page.evaluate(readAccount);
  const releases: ReleaseCount[] = [];
  const warnings: string[] = [];

  for (const release of account.releases) {
    const seeds = await resolveTrackSeeds(page, release);
    if (seeds.length === 0) {
      warnings.push(`${release.title} is live, but its track list didn't load.`);
      continue;
    }
    const charts = await page.evaluate(readCharts, seeds.map((track) => track.id));
    const tracks: TrackCount[] = seeds.map((seed) => {
      const chart = charts.find((item) => item.id === seed.id);
      const counts = countsFromPlatformRows(chart?.rows ?? []);
      if (!chart?.ok) warnings.push(`No all-time chart for ${seed.title ?? release.title}.`);
      return {
        title: seed.title ?? release.title,
        isrc: seed.isrc,
        spotify: counts.spotify,
        apple: counts.apple,
        youtube: counts.youtube,
      };
    });
    releases.push({
      id: release.id,
      title: release.title,
      type: release.type,
      releaseDate: release.releaseDate,
      upc: release.upc,
      spotify: sum(tracks, "spotify"),
      apple: sum(tracks, "apple"),
      youtube: sum(tracks, "youtube"),
      tracks,
    });
  }

  const artistName = account.artistName;
  return {
    source: "unitedmasters",
    artistName,
    releases,
    fetchedAt: new Date().toISOString(),
    tried: [
      "/api/v1/releases/get-releases-data",
      "/api/v2/streaming-analytics/current-stats-by-platform",
    ],
    warnings: warnings.slice(0, 8),
    note: releases.length
      ? "All-time streams from the chart on each live song. Album and EP rows keep project totals, with each song listed underneath. Drafts and taken-down releases are left out. Spotify, Apple Music, and YouTube report on about a 2–3 day delay."
      : `Signed in${artistName ? ` as ${artistName}` : ""}, but no live songs were on the account.`,
  };
}

async function resolveTrackSeeds(page: Page, release: LiveRelease): Promise<TrackSeed[]> {
  const fromOrder = release.tracks;
  const needsReleasePage =
    isMultiTrackRelease(release.type, fromOrder.length) ||
    fromOrder.length === 0 ||
    fromOrder.some((track) => !track.title);

  if (!needsReleasePage) return fromOrder;

  const fromPage = await tracksFromReleasePage(page, release.id);
  const fromApi = fromPage.length > 0 ? [] : await tracksFromReleaseApi(page, release.id);
  return chooseTrackSeeds(release.type, fromOrder, fromPage.length > 0 ? fromPage : fromApi);
}

async function tracksFromReleasePage(page: Page, releaseId: string): Promise<TrackSeed[]> {
  await page.goto(`https://unitedmasters.com/artist/release/${releaseId}/details`, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  await page.waitForTimeout(1200);
  return page.evaluate(collectTrackLinks);
}

async function tracksFromReleaseApi(page: Page, releaseId: string): Promise<TrackSeed[]> {
  return page.evaluate(async (id) => {
    const headers = { accept: "application/json" };
    const paths = [
      `/api/v1/releases/get-release?release_id=${id}`,
      `/api/v1/releases/get-release-data?release_id=${id}`,
      `/api/v1/releases/${id}`,
      `/api/v2/releases/${id}`,
    ];
    for (const path of paths) {
      try {
        const response = await fetch(path, { credentials: "include", headers });
        if (!response.ok) continue;
        const body = (await response.json()) as unknown;
        const tracks = tracksFromUnknown(body);
        if (tracks.length > 0) return tracks;
      } catch {
        // Try the next release endpoint.
      }
    }
    return [] as TrackSeed[];

    function tracksFromUnknown(value: unknown): TrackSeed[] {
      if (!value || typeof value !== "object") return [];
      const record = value as Record<string, unknown>;
      const release =
        record.release && typeof record.release === "object"
          ? (record.release as Record<string, unknown>)
          : record;
      const buckets = [release.track_order, release.tracks, release.songs, record.tracks, record.track_order];
      for (const bucket of buckets) {
        const tracks = tracksIn(bucket);
        if (tracks.length > 0) return tracks;
      }
      return [];
    }

    function tracksIn(value: unknown): TrackSeed[] {
      if (!Array.isArray(value)) return [];
      const tracks: TrackSeed[] = [];
      for (const item of value) {
        if (typeof item === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(item)) {
          tracks.push({ id: item, title: null, isrc: null });
          continue;
        }
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        const rawId = row.id ?? row.track_id;
        if (typeof rawId !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(rawId)) continue;
        tracks.push({
          id: rawId,
          title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : null,
          isrc: typeof row.isrc === "string" ? row.isrc : null,
        });
      }
      return tracks;
    }
  }, releaseId);
}

function sum(tracks: TrackCount[], platform: Platform): number | null {
  const values = tracks.map((track) => track[platform]).filter((value): value is number => value != null);
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0);
}

async function readAccount(): Promise<{ artistName: string | null; releases: LiveRelease[] }> {
  const headers = { accept: "application/json" };
  const [meResponse, releasesResponse] = await Promise.all([
    fetch("/api/v2/artists/me", { credentials: "include", headers }),
    fetch("/api/v1/releases/get-releases-data", { credentials: "include", headers }),
  ]);
  const me = (await meResponse.json()) as { profile?: { name?: unknown } };
  const body = (await releasesResponse.json()) as { releases?: unknown };
  const releases = Array.isArray(body.releases) ? body.releases : [];
  const live = releases.flatMap((release) => {
    if (!release || typeof release !== "object") return [];
    const record = release as Record<string, unknown>;
    if (String(record.status ?? "").toLowerCase() !== "live") return [];
    const id = typeof record.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(record.id) ? record.id : "";
    if (!id) return [];
    const date = typeof record.release_date === "string" ? record.release_date.slice(0, 10) : null;
    return [
      {
        id,
        title: typeof record.title === "string" && record.title.trim() ? record.title.trim() : "Untitled",
        releaseDate: date,
        upc: typeof record.upc === "string" ? record.upc : null,
        type: typeof record.release_type === "string" ? record.release_type : null,
        tracks: tracksIn(record.track_order ?? record.tracks),
      },
    ];
  });
  return {
    artistName: typeof me.profile?.name === "string" ? me.profile.name : null,
    releases: live,
  };

  function tracksIn(value: unknown): TrackSeed[] {
    if (!Array.isArray(value)) return [];
    const tracks: TrackSeed[] = [];
    for (const item of value) {
      if (typeof item === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(item)) {
        tracks.push({ id: item, title: null, isrc: null });
        continue;
      }
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const rawId = record.id ?? record.track_id;
      if (typeof rawId !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(rawId)) continue;
      tracks.push({
        id: rawId,
        title: typeof record.title === "string" && record.title.trim() ? record.title.trim() : null,
        isrc: typeof record.isrc === "string" ? record.isrc : null,
      });
    }
    return tracks;
  }
}

function collectTrackLinks(): TrackSeed[] {
  const tracks: TrackSeed[] = [];
  for (const link of document.querySelectorAll("a[href*='/track/']")) {
    const href = link.getAttribute("href") ?? "";
    const match = href.match(/\/track\/([A-Za-z0-9_-]{1,40})\/details/);
    if (!match) continue;
    const raw = (link.textContent ?? "").replace(/\s+/g, " ").trim();
    const isrc = raw.match(/[A-Z]{2}[A-Z0-9]{3}\d{7}/)?.[0] ?? null;
    const beforeIsrc = isrc ? raw.slice(0, raw.indexOf(isrc)) : raw;
    const title = beforeIsrc.replace(/^\d+\s*/, "").replace(/\s+/g, " ").trim();
    const existing = tracks.find((track) => track.id === match[1]);
    if (existing) {
      if (!existing.title && title) existing.title = title;
      if (!existing.isrc && isrc) existing.isrc = isrc;
      continue;
    }
    tracks.push({ id: match[1], title: title || null, isrc });
  }
  return tracks;
}

async function readCharts(ids: string[]): Promise<{ id: string; ok: boolean; rows: PlatformRow[] }[]> {
  const results = [];
  for (const id of ids) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) {
      results.push({ id, ok: false, rows: [] });
      continue;
    }
    const response = await fetch(
      `/api/v2/streaming-analytics/current-stats-by-platform?track_id=${id}`,
      { credentials: "include", headers: { accept: "application/json" } },
    );
    if (!response.ok) {
      results.push({ id, ok: false, rows: [] });
      continue;
    }
    const body = (await response.json()) as unknown;
    results.push({ id, ok: true, rows: Array.isArray(body) ? (body as PlatformRow[]) : [] });
  }
  return results;
}
