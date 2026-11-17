// The prototype has no login, so every server it starts must listen on
// 127.0.0.1 only (#67, SA-28). Next.js listens on every interface by default.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "../..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

test("npm run dev and npm start listen on 127.0.0.1 only", () => {
  assert.match(pkg.scripts.dev, /^next dev -H 127\.0\.0\.1\b/);
  assert.match(pkg.scripts.start, /^next start -H 127\.0\.0\.1\b/);
});

test("the end-to-end test server listens on 127.0.0.1 only", () => {
  const config = readFileSync(path.join(root, "playwright.config.ts"), "utf8");
  const starts = config.match(/next (dev|start)[^`"]*/g) ?? [];
  assert.ok(starts.length > 0);
  for (const cmd of starts) assert.match(cmd, /-H 127\.0\.0\.1\b/, cmd);
});
