import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseTrackSeeds,
  countsFromPlatformRows,
  isMultiTrackRelease,
} from "./insights.ts";

test("reads the all-time chart for the three stores", () => {
  const counts = countsFromPlatformRows([
    { platform: "Apple Music", alltime_streams: 115, track_id: "rZEbmQANTqGt" },
    { platform: "Spotify", alltime_streams: 7377 },
    { platform: "YouTube", alltime_streams: 9 },
    { platform: "TikTok", alltime_streams: 40 },
  ]);
  assert.deepEqual(counts, { spotify: 7377, apple: 115, youtube: 9 });
});

test("leaves a store empty when the chart has no row for it", () => {
  const counts = countsFromPlatformRows([{ platform: "Spotify", alltime_streams: 12 }]);
  assert.equal(counts.spotify, 12);
  assert.equal(counts.apple, null);
  assert.equal(counts.youtube, null);
});

test("treats albums and EPs as multi-track projects", () => {
  assert.equal(isMultiTrackRelease("Album"), true);
  assert.equal(isMultiTrackRelease("EP"), true);
  assert.equal(isMultiTrackRelease("Single"), false);
  assert.equal(isMultiTrackRelease("Single", 4), true);
});

test("uses the full album track list even when track_order only named one song", () => {
  const seeds = chooseTrackSeeds(
    "Album",
    [{ id: "a1", title: "Paper Lanterns", isrc: "US1" }],
    [
      { id: "a1", title: "Paper Lanterns", isrc: "US1" },
      { id: "a2", title: "Second Desk", isrc: "US2" },
      { id: "a3", title: "Closed Sundays", isrc: null },
    ],
  );
  assert.equal(seeds.length, 3);
  assert.equal(seeds[1]?.title, "Second Desk");
  assert.equal(seeds[1]?.isrc, "US2");
});

test("keeps a titled single without requiring the release page list", () => {
  const seeds = chooseTrackSeeds(
    "Single",
    [{ id: "s1", title: "Glass Hotel", isrc: "US9" }],
    [],
  );
  assert.deepEqual(seeds, [{ id: "s1", title: "Glass Hotel", isrc: "US9" }]);
});
