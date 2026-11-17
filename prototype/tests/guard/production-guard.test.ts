import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCKED_PAGE, blocksRequests, vercelBuildError } from "../../lib/production-guard.ts";

test("a production server refuses requests", () => {
  assert.equal(blocksRequests({ NODE_ENV: "production" }), true);
  assert.equal(blocksRequests({ NODE_ENV: "production", PROTOTYPE_ALLOW_PRODUCTION: "true" }), true);
  assert.equal(blocksRequests({ NODE_ENV: "production", PROTOTYPE_ALLOW_PRODUCTION: "0" }), true);
});

test("dev, tests and an explicit opt-in are allowed", () => {
  assert.equal(blocksRequests({ NODE_ENV: "development" }), false);
  assert.equal(blocksRequests({ NODE_ENV: "test" }), false);
  assert.equal(blocksRequests({ NODE_ENV: "production", PROTOTYPE_ALLOW_PRODUCTION: "1" }), false);
});

test("the blocked page names no data", () => {
  assert.match(BLOCKED_PAGE, /Not available/);
  assert.doesNotMatch(BLOCKED_PAGE, /evaluation|rating|Carta/i);
});

test("a build on Vercel fails, a local build doesn't", () => {
  assert.match(vercelBuildError({ VERCEL: "1" }) ?? "", /can't be deployed/);
  assert.equal(vercelBuildError({}), null);
});
