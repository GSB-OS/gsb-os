// Refuses every request when the prototype runs as a production server (Next.js
// 16 "proxy", formerly middleware). The prototype has no login and serves
// Stanford-internal evaluation data, so it's for `npm run dev` on a laptop only
// (#46, SA-06). Set PROTOTYPE_ALLOW_PRODUCTION=1 to run `next start` locally on
// purpose, as the end-to-end tests do. Without a matcher the proxy runs for
// every path, static files included.

import { NextResponse } from "next/server";
import { BLOCKED_PAGE, blocksRequests } from "./lib/production-guard.ts";

export function proxy() {
  if (!blocksRequests(process.env)) return NextResponse.next();
  return new NextResponse(BLOCKED_PAGE, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
