import assert from "node:assert/strict";
import test from "node:test";
import {
  extractApiPaths,
  extractGraphqlQueries,
  extractScriptSrcs,
  isSafeApiPath,
  substituteArtist,
} from "./discover.ts";

test("keeps stream endpoints and drops logout", () => {
  const source = `
    fetch("/api/v2/artists/{artist_id}/streams")
    fetch("/api/v1/auth/logout")
    fetch("/api/v1/analytics/release-stats?period=alltime")
  `;
  const paths = extractApiPaths(source).map((path) => substituteArtist(path, "art_1"));
  assert.deepEqual(
    paths.filter(isSafeApiPath),
    ["/api/v2/artists/art_1/streams", "/api/v1/analytics/release-stats?period=alltime"],
  );
});

test("extracts a stream query and its fragment", () => {
  const source = `
    const doc = \`query ReleaseStreams($artistId: ID!) { artist(id: $artistId) { releases { ...ReleaseStreams } } }\`;
    fragment ReleaseStreams on Release { title spotifyStreams appleMusicStreams }
  `;
  const [query] = extractGraphqlQueries(source);
  assert.match(query, /query ReleaseStreams/);
  assert.match(query, /fragment ReleaseStreams/);
  assert.doesNotMatch(query, /mutation/);
});

test("rejects script paths that leave the site", () => {
  const srcs = extractScriptSrcs(`<script src="/dist/public/user/bundle.js"></script><script src="//evil.example/a.js"></script>`);
  assert.deepEqual(srcs, ["/dist/public/user/bundle.js"]);
});
