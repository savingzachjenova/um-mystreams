import type { Catalog } from "./types";

/** A fictional catalog so the ledger is usable before a session is pasted. */
export function sampleCatalog(now = "2026-11-30T23:00:00.000Z"): Catalog {
  return {
    source: "sample",
    artistName: "Mara Voss",
    fetchedAt: now,
    tried: [],
    warnings: [],
    note: "Sample catalog. These releases and counts are invented so you can see the ledger before connecting your UnitedMasters account.",
    releases: [
      {
        id: "glass-hotel",
        title: "Glass Hotel",
        type: "Single",
        releaseDate: "2026-09-12",
        upc: "00602500000001",
        spotify: 184420,
        apple: 61230,
        youtube: 24010,
        tracks: [
          {
            title: "Glass Hotel",
            isrc: "USMV22600001",
            spotify: 184420,
            apple: 61230,
            youtube: 24010,
          },
        ],
      },
      {
        id: "low-winter",
        title: "Low Winter",
        type: "EP",
        releaseDate: "2026-01-24",
        upc: "00602500000018",
        spotify: 96040,
        apple: 41102,
        youtube: 12880,
        tracks: [
          { title: "Salt Line", isrc: "USMV22600002", spotify: 40210, apple: 18004, youtube: 5110 },
          { title: "Room Tone", isrc: "USMV22600003", spotify: 33100, apple: 14020, youtube: 4200 },
          { title: "After the Ferry", isrc: "USMV22600004", spotify: 22730, apple: 9078, youtube: 3570 },
        ],
      },
      {
        id: "north-market",
        title: "North Market",
        type: "Single",
        releaseDate: "2025-06-06",
        upc: "00602500000025",
        spotify: 55210,
        apple: 19840,
        youtube: 8660,
        tracks: [
          {
            title: "North Market",
            isrc: "USMV22500011",
            spotify: 55210,
            apple: 19840,
            youtube: 8660,
          },
        ],
      },
      {
        id: "paper-lanterns",
        title: "Paper Lanterns",
        type: "Album",
        releaseDate: "2024-11-01",
        upc: "00602500000032",
        spotify: 120880,
        apple: 73440,
        youtube: 19120,
        tracks: [
          { title: "Paper Lanterns", isrc: "USMV22400021", spotify: 41002, apple: 25010, youtube: 6400 },
          { title: "Second Desk", isrc: "USMV22400022", spotify: 28840, apple: 17110, youtube: 4020 },
          { title: "Closed Sundays", isrc: "USMV22400023", spotify: 22010, apple: 14002, youtube: 3900 },
          { title: "The Last Tram", isrc: "USMV22400024", spotify: 29028, apple: 17318, youtube: 4800 },
        ],
      },
    ],
  };
}
