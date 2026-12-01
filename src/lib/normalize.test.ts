import assert from "node:assert/strict";
import test from "node:test";
import { catalogFromCsv } from "./csv.ts";
import { normalizeCatalog } from "./normalize.ts";

test("rolls platform rows up to a release and keeps tracks", () => {
  const releases = normalizeCatalog({
    releases: [
      {
        id: "rel_1",
        title: "Cold Open",
        release_type: "Single",
        release_date: "2025-02-14",
        upc: "123",
        platforms: [
          { name: "Spotify", streams: 48210 },
          { name: "Apple Music", streams: 19002 },
          { name: "YouTube", streams: 4400 },
        ],
        tracks: [
          {
            title: "Cold Open",
            isrc: "USAAA2400001",
            spotify_streams: 48210,
            apple_music_streams: 19002,
            youtube_streams: 4400,
          },
        ],
      },
      {
        title: "Second Desk",
        release_type: "Single",
        store_rows: [
          { store: "Spotify", streams: 100 },
          { store: "Apple Music", streams: 40 },
        ],
      },
    ],
  });

  assert.equal(releases[0]?.title, "Cold Open");
  assert.equal(releases[0]?.spotify, 48210);
  assert.equal(releases[0]?.apple, 19002);
  assert.equal(releases[0]?.youtube, 4400);
  assert.equal(releases[0]?.upc, "123");
  assert.equal(releases[0]?.tracks[0]?.isrc, "USAAA2400001");
  assert.equal(releases[1]?.title, "Second Desk");
  assert.equal(releases[1]?.spotify, 100);
  assert.equal(releases[1]?.apple, 40);
});

test("sums track streams when the release has no total of its own", () => {
  const releases = normalizeCatalog([
    { release_title: "Low Winter", track_title: "Salt Line", spotify_streams: 10, apple_music_streams: 4 },
    { release_title: "Low Winter", track_title: "Room Tone", spotify_streams: 7, apple_music_streams: 2 },
  ]);
  assert.equal(releases.length, 1);
  assert.equal(releases[0]?.spotify, 17);
  assert.equal(releases[0]?.apple, 6);
  assert.equal(releases[0]?.tracks.length, 2);
});

test("reads a store column from a csv", () => {
  const csv = [
    "Release,Track,Store,Number of Plays,ISRC",
    "Glass Hotel,Glass Hotel,Spotify,1200,USMV1",
    "Glass Hotel,Glass Hotel,Apple Music,800,USMV1",
    "Glass Hotel,Glass Hotel,YouTube,90,USMV1",
  ].join("\n");
  const releases = catalogFromCsv(csv);
  assert.equal(releases.length, 1);
  assert.equal(releases[0]?.spotify, 1200);
  assert.equal(releases[0]?.apple, 800);
  assert.equal(releases[0]?.youtube, 90);
  assert.equal(releases[0]?.tracks[0]?.isrc, "USMV1");
});
