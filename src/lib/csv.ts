import { normalizeCatalog } from "./normalize.ts";
import type { ReleaseCount } from "./types";

/** Turn a Wallet or Insights CSV into release rows. */
export function catalogFromCsv(text: string): ReleaseCount[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const objects = rows.slice(1).filter((row) => row.some((cell) => cell.trim())).map((row) => {
    const record: Record<string, string> = {};
    header.forEach((key, index) => {
      if (!key) return;
      record[renameHeader(key)] = row[index]?.trim() ?? "";
    });
    return record;
  });
  return normalizeCatalog(objects);
}

function renameHeader(header: string): string {
  const compact = header.replace(/\s+/g, " ").trim();
  const aliases: Record<string, string> = {
    release: "release_title",
    "release title": "release_title",
    "release name": "release_title",
    product: "release_title",
    album: "release_title",
    "album title": "release_title",
    track: "track_title",
    "track title": "track_title",
    "track name": "track_title",
    song: "track_title",
    store: "store",
    dsp: "store",
    platform: "store",
    service: "store",
    retailer: "store",
    streams: "streams",
    plays: "streams",
    "number of plays": "streams",
    "stream count": "streams",
    "all time streams": "streams",
    "all-time streams": "streams",
    spotify: "spotify_streams",
    "apple music": "apple_music_streams",
    "apple": "apple_music_streams",
    youtube: "youtube_streams",
    "you tube": "youtube_streams",
    isrc: "isrc",
    upc: "upc",
    date: "release_date",
    "release date": "release_date",
  };
  return aliases[compact] ?? compact.replace(/\s+/g, "_");
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

export function catalogToCsv(releases: ReleaseCount[]): string {
  const lines = [
    ["Release", "Type", "Release date", "UPC", "Track", "ISRC", "Spotify", "Apple Music", "YouTube"].join(","),
  ];
  for (const release of releases) {
    if (release.tracks.length === 0) {
      lines.push(csvLine(release, null, false));
      continue;
    }
    if (release.tracks.length > 1) {
      lines.push(csvLine(release, null, true));
    }
    for (const track of release.tracks) {
      lines.push(csvLine(release, track, false));
    }
  }
  return lines.join("\n");
}

function csvLine(
  release: ReleaseCount,
  track: ReleaseCount["tracks"][number] | null,
  projectTotal: boolean,
): string {
  const spotify = track?.spotify ?? release.spotify;
  const apple = track?.apple ?? release.apple;
  const youtube = track?.youtube ?? release.youtube;
  return [
    release.title,
    release.type ?? "",
    release.releaseDate ?? "",
    release.upc ?? "",
    projectTotal ? "Project total" : (track?.title ?? ""),
    track?.isrc ?? "",
    spotify ?? "",
    apple ?? "",
    youtube ?? "",
  ]
    .map(csvCell)
    .join(",");
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}
