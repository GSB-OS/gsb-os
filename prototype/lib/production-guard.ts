// Keeps the prototype from serving Stanford-internal data in production (#46,
// SA-06). The prototype has no login, so proxy.ts refuses every request in a
// production server unless PROTOTYPE_ALLOW_PRODUCTION=1 is set on purpose, for
// example to run the end-to-end tests against `next start` on a laptop.
// next.config.ts separately stops `next build` on Vercel.
// No imports, so `node --test` can run it directly.

export type Env = Record<string, string | undefined>;

/** True when the prototype must refuse requests. */
export function blocksRequests(env: Env): boolean {
  return env.NODE_ENV === "production" && env.PROTOTYPE_ALLOW_PRODUCTION !== "1";
}

/** The short page every refused request gets. */
export const BLOCKED_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Not available</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 4rem auto; padding: 0 1rem; line-height: 1.5">
<h1 style="font-size: 1.5rem">Not available</h1>
<p>This is the GSB OS Academics prototype, which runs on a laptop only. Its pages are in GSB OS, behind the Stanford sign-in.</p>
</body>
</html>
`;

/** The error `next build` throws when it runs on Vercel, or null when the build may go on. */
export function vercelBuildError(env: Env): string | null {
  if (!env.VERCEL) return null;
  return (
    "The Academics prototype can't be deployed. It has no login and serves Stanford-internal data (issue #46). " +
    "Deploy the shared app at the repo root instead, where these pages sit behind the Stanford sign-in."
  );
}
