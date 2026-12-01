import assert from "node:assert/strict";
import test from "node:test";
import { parseSession } from "./session.ts";

const VALUE = "eyJfZnJlc2giOmZhbHNlLCJfcGVybWFuZW50Ijp0cnVlfQ.aw4M0A.wmvjnZx9hOOJ-qUSqXc5Q6GKsvg";

test("accepts a raw session value", () => {
  assert.equal(parseSession(`  ${VALUE}  `), VALUE);
});

test("extracts session from a cookie header", () => {
  assert.equal(parseSession(`session=${VALUE}; other=abc`), VALUE);
});

test("rejects embedded newlines and short values", () => {
  assert.equal(parseSession(`${VALUE.slice(0, 30)}\n${VALUE.slice(30)}`), null);
  assert.equal(parseSession("session=short"), null);
  assert.equal(parseSession(""), null);
});
