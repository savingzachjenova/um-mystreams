import assert from "node:assert/strict";
import test from "node:test";
import { countsFromPlatformRows } from "./insights.ts";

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
