import type { Platform, ReleaseCount, TrackCount } from "./types";

type Kind = "alltime" | "period";

type Observation = {
  release: string;
  track: string | null;
  platform: Platform;
  value: number;
  kind: Kind;
};

type ReleaseMeta = {
  id?: string;
  type?: string;
  releaseDate?: string;
  upc?: string;
  tracks: Map<string, { isrc?: string }>;
};

const RELEASE_KEYS = [
  "release_title",
  "releaseTitle",
  "release_name",
  "releaseName",
  "album_title",
  "albumTitle",
  "album",
  "product_title",
  "productTitle",
];
const TRACK_KEYS = [
  "track_title",
  "trackTitle",
  "track_name",
  "trackName",
  "song_title",
  "songTitle",
  "song",
  "recording",
];
const GENERIC_KEYS = ["title", "name", "label"];
const DATE_KEYS = [
  "release_date",
  "releaseDate",
  "released_at",
  "releasedAt",
  "original_release_date",
  "street_date",
  "streetDate",
];
const TYPE_KEYS = ["release_type", "releaseType", "product_type", "productType"];
const UPC_KEYS = ["upc", "upc_code", "upcCode"];
const ISRC_KEYS = ["isrc"];
const ID_KEYS = ["id", "release_id", "releaseId"];
const PLATFORM_KEYS = ["platform", "dsp", "store", "service", "retailer", "partner", "source"];
const PERIOD_KEYS = /^(date|day|timestamp|period_start|periodStart|stat_date|stream_date|streamDate)$/i;

export function normalizeCatalog(input: unknown): ReleaseCount[] {
  const observations: Observation[] = [];
  const meta = new Map<string, ReleaseMeta>();
  const roots = Array.isArray(input) ? input : [input];
  for (const root of roots) {
    walk(root, { release: null, track: null }, observations, meta, 0);
  }
  return rollup(dedupe(observations), meta);
}

export function releaseTotal(release: Pick<ReleaseCount, "spotify" | "apple" | "youtube">): number {
  return (release.spotify ?? 0) + (release.apple ?? 0) + (release.youtube ?? 0);
}

function dedupe(rows: Observation[]): Observation[] {
  const seen = new Set<string>();
  const out: Observation[] = [];
  for (const row of rows) {
    const key = [row.release, row.track ?? "", row.platform, row.kind, row.value].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function rollup(rows: Observation[], meta: Map<string, ReleaseMeta>): ReleaseCount[] {
  const byRelease = new Map<string, Observation[]>();
  for (const row of rows) {
    const key = norm(row.release);
    const list = byRelease.get(key) ?? [];
    list.push(row);
    byRelease.set(key, list);
  }

  const releases: ReleaseCount[] = [];
  for (const [key, list] of byRelease) {
    const info = meta.get(key);
    const title = list[0]?.release ?? key;
    const tracks = trackRows(list, info);
    const release: ReleaseCount = {
      id: info?.id || slug(title),
      title,
      type: info?.type ?? null,
      releaseDate: info?.releaseDate ?? null,
      upc: info?.upc ?? null,
      spotify: platformTotal(list, "spotify"),
      apple: platformTotal(list, "apple"),
      youtube: platformTotal(list, "youtube"),
      tracks,
    };
    if (
      release.spotify == null &&
      release.apple == null &&
      release.youtube == null
    ) {
      continue;
    }
    releases.push(release);
  }

  releases.sort((a, b) => releaseTotal(b) - releaseTotal(a) || a.title.localeCompare(b.title));
  return releases;
}

function platformTotal(list: Observation[], platform: Platform): number | null {
  const mine = list.filter((row) => row.platform === platform);
  if (mine.length === 0) return null;
  const releaseAll = mine.filter((row) => row.track == null && row.kind === "alltime");
  if (releaseAll.length) return max(releaseAll);
  const trackAll = mine.filter((row) => row.track != null && row.kind === "alltime");
  if (trackAll.length) return sumByTrack(trackAll);
  const releasePeriod = mine.filter((row) => row.track == null && row.kind === "period");
  if (releasePeriod.length) return releasePeriod.reduce((sum, row) => sum + row.value, 0);
  return mine.reduce((sum, row) => sum + row.value, 0);
}

function trackRows(list: Observation[], info: ReleaseMeta | undefined): TrackCount[] {
  const names = new Set<string>();
  for (const row of list) {
    if (row.track) names.add(row.track);
  }
  const tracks: TrackCount[] = [];
  for (const title of names) {
    const mine = list.filter((row) => row.track === title);
    const track: TrackCount = {
      title,
      isrc: info?.tracks.get(norm(title))?.isrc ?? null,
      spotify: platformTotal(mine.map((row) => ({ ...row, track: null })), "spotify"),
      apple: platformTotal(mine.map((row) => ({ ...row, track: null })), "apple"),
      youtube: platformTotal(mine.map((row) => ({ ...row, track: null })), "youtube"),
    };
    if (track.spotify != null || track.apple != null || track.youtube != null) {
      tracks.push(track);
    }
  }
  tracks.sort((a, b) => releaseTotal(b) - releaseTotal(a) || a.title.localeCompare(b.title));
  return tracks;
}

function max(rows: Observation[]): number {
  return rows.reduce((best, row) => Math.max(best, row.value), 0);
}

function sumByTrack(rows: Observation[]): number {
  const byTrack = new Map<string, number>();
  for (const row of rows) {
    const key = row.track ?? "";
    byTrack.set(key, Math.max(byTrack.get(key) ?? 0, row.value));
  }
  let sum = 0;
  for (const value of byTrack.values()) sum += value;
  return sum;
}

type Ctx = { release: string | null; track: string | null };

function walk(
  node: unknown,
  ctx: Ctx,
  out: Observation[],
  meta: Map<string, ReleaseMeta>,
  depth: number,
) {
  if (depth > 40 || node == null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item, ctx, out, meta, depth + 1);
    return;
  }

  const obj = node as Record<string, unknown>;
  const next: Ctx = { ...ctx };
  const release = pickString(obj, RELEASE_KEYS);
  const track = pickString(obj, TRACK_KEYS);
  const generic = pickString(obj, GENERIC_KEYS);
  const hasOwnCount = Object.entries(obj).some(([key, value]) => {
    return asCount(value) != null && (platformFromText(key) != null || countKind(key) != null);
  });
  if (release && !isPlatformName(release)) next.release = release;
  if (track && !isPlatformName(track)) next.track = track;
  const isrc = pickString(obj, ISRC_KEYS);
  if (generic && !isPlatformName(generic)) {
    if (!next.release) next.release = generic;
    else if (!next.track && generic !== next.release && (isrc != null || hasOwnCount)) {
      next.track = generic;
    }
  }
  if (isrc && !next.track) {
    const named = generic && !isPlatformName(generic) ? generic : next.release;
    if (named) next.track = named;
  }

  if (next.release) rememberMeta(obj, next, meta);
  collectCounts(obj, next, out);

  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") walk(value, next, out, meta, depth + 1);
  }
}

function rememberMeta(obj: Record<string, unknown>, ctx: Ctx, meta: Map<string, ReleaseMeta>) {
  if (!ctx.release) return;
  const key = norm(ctx.release);
  const bucket: ReleaseMeta = meta.get(key) ?? { tracks: new Map() };
  const date = pickString(obj, DATE_KEYS);
  const type = pickString(obj, TYPE_KEYS);
  const upc = pickString(obj, UPC_KEYS);
  const id = pickString(obj, ID_KEYS);
  if (date && !bucket.releaseDate) bucket.releaseDate = date.slice(0, 10);
  if (type && !isPlatformName(type) && !bucket.type) bucket.type = type;
  if (upc && !bucket.upc) bucket.upc = upc;
  if (id && !bucket.id && id !== type) bucket.id = id;
  if (ctx.track) {
    const isrc = pickString(obj, ISRC_KEYS);
    const track = bucket.tracks.get(norm(ctx.track)) ?? {};
    if (isrc) track.isrc = isrc;
    bucket.tracks.set(norm(ctx.track), track);
  }
  meta.set(key, bucket);
}

function collectCounts(obj: Record<string, unknown>, ctx: Ctx, out: Observation[]) {
  if (!ctx.release) return;
  const period = Object.keys(obj).some((key) => PERIOD_KEYS.test(key));
  const platformName = pickString(obj, PLATFORM_KEYS);
  const platform = platformName ? platformFromText(platformName) : null;

  if (platform) {
    for (const [key, value] of Object.entries(obj)) {
      if (platformFromText(key)) continue;
      const kind = countKind(key);
      const count = asCount(value);
      if (!kind || count == null) continue;
      out.push({
        release: ctx.release,
        track: ctx.track,
        platform,
        value: count,
        kind: period ? "period" : kind,
      });
    }
  }

  for (const [key, value] of Object.entries(obj)) {
    const fromKey = platformFromText(key);
    const count = asCount(value);
    if (!fromKey || count == null) continue;
    const kind = countKind(key) ?? "alltime";
    out.push({
      release: ctx.release,
      track: ctx.track,
      platform: fromKey,
      value: count,
      kind: period ? "period" : kind,
    });
  }
}

function countKind(key: string): Kind | null {
  const text = key.toLowerCase();
  if (/percent|pct|rate|delta|change|rank/.test(text)) return null;
  if (/listener|follow/.test(text) && !/stream|play/.test(text)) return null;
  if (!/stream|play/.test(text) && text !== "count" && text !== "value" && text !== "total") {
    return null;
  }
  if (/daily|weekly|monthly|period|day_|week_|month_/.test(text)) return "period";
  return "alltime";
}

function asCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1e12) {
    return Math.round(value);
  }
  if (typeof value === "string" && /^\d{1,12}(?:\.\d+)?$/.test(value.trim())) {
    return Math.round(Number(value.trim()));
  }
  return null;
}

function platformFromText(value: string): Platform | null {
  const text = value.toLowerCase().replace(/[^a-z]/g, "");
  if (!text || text === "source") return null;
  if (text.includes("spotify")) return "spotify";
  if (text.includes("apple") || text.includes("itunes")) return "apple";
  if (text.includes("youtube") || text === "yt") return "youtube";
  return null;
}

function isPlatformName(value: string): boolean {
  return platformFromText(value) != null && value.trim().length < 40;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed && trimmed.length <= 200) return trimmed;
    }
    if (typeof value === "number" && keys === ID_KEYS) return String(value);
  }
  const lower = new Map(Object.entries(obj).map(([key, value]) => [key.toLowerCase(), value]));
  for (const key of keys) {
    const value = lower.get(key.toLowerCase());
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed && trimmed.length <= 200) return trimmed;
    }
  }
  return null;
}

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function slug(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base || "release";
}
