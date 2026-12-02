# Cost controls

This file lists every paid or metered service GSB OS uses and each control that keeps its use in check. Each control names the file and the value in the code. Where the code doesn't control a cost, this file says so and says what would.

## Services

| Service | What GSB OS uses it for | Plan | Controlled in code? |
|---|---|---|---|
| Vercel | Hosting, server functions and the daily cron job | Hobby, the free plan. The team decided to stay on it (`docs/modules/marketplace.md:292-293`). | Partly. Per-student limits and capped lists bound the work one account can cause. Nothing caps total traffic. |
| Vercel Blob | Marketplace listing photos | Hobby | Yes. See "Vercel Blob". |
| Neon | Postgres databases: separate dev, preview and production projects | The repo doesn't record which Neon plan each project is on. | Partly. Row limits and cleanup keep tables small. Nothing caps storage or compute. |
| Google sign-in | The only way to sign in, with a @stanford.edu Google account | The repo records no charge for it. | No rate limit of its own. See "Google sign-in". |
| Claude | Offline summaries of course comments and syllabi for Academics | Bruno's personal Claude subscription, through Claude Code's command-line tool (an accepted risk recorded in PR #152) | Yes. Visitors can't trigger it. See "Claude". |
| Stanford event sites | Sources for the daily Events import | Free public sites | Yes. See "Events import cron". |
| GitHub Actions | The security workflow on pull requests and pushes to `main` | The repo doesn't record the GitHub plan. | Each job stops after 10 minutes (`.github/workflows/security.yml`). |

Pwned Passwords is no longer used. Its check only ran at password sign-up, and since Google became the only way to sign in (PR #128), nothing in the app calls sign-up. The code is still in `lib/auth/screen.ts` and `lib/auth/accounts.ts`, used only by their tests.

## Vercel

| Control | Value | File |
|---|---|---|
| Longest run of the Events cron function | 300 seconds | `app/api/cron/import-events/route.ts:17` (`maxDuration`) |
| Events import stops starting new requests after | 240 seconds | `lib/events/import/limits.js` (`runBudgetMs`) |
| Cron schedule | Once a day, 13:00 UTC | `vercel.json` |
| Signed-out visitors | Sent to `/about` or `/sign-in` by a cookie check before any page runs | `proxy.ts` |

Hobby cron jobs can run at most once a day (`docs/modules/rideshare.md:237`). No other route sets `maxDuration`, so every other function runs under Vercel's default time limit.

Every deploy runs the database migrations and loads the Academics course data before building (`package.json`, `vercel-build`). This uses database time on each preview and production deploy.

**Not controlled by code:** the total number of function calls and the CPU time across the whole site. No site-wide request cap exists. The per-student limits below bound what one signed-in account can do. Vercel's Hobby plan limits are what cap the rest, and the Vercel Usage tab shows how close the site is.

## Vercel Blob (Marketplace photos)

On Hobby, Blob includes 1 GB of storage, 2,000 advanced operations (uploads and lists), 10,000 simple operations (reads the CDN hasn't cached) and 10 GB of data transfer each month. Hobby doesn't bill for going over any of them. It blocks Blob, and every photo on the site stops loading (`docs/modules/marketplace.md:291-297`). The code guards each one.

| Control | Value | File |
|---|---|---|
| Site-wide upload pause | Uploads pause at 1,800 Blob operations in any 30 days, leaving 200 of the 2,000 for account deletions. Each upload costs 1 operation, because limits are checked against the upload log in the database (`listing_photo_uploads`) instead of listing Blob. The log counts every upload exactly, removed and abandoned ones included. Listings can still be posted without photos. | `lib/marketplace/limits.js` (`PHOTO_BUDGET.opsPer30Days`), PR #162 |
| Fewer photos in a busy month | Once 900 operations are used in 30 days, new listings take at most 2 photos instead of 5. `createListing` and `updateListing` enforce it on the server, and it goes back to 5 as uploads age out of the 30 days. | `lib/marketplace/limits.js` (`PHOTO_BUDGET.reducedFrom`, `reducedPhotosMax`, `photosPerListing`) |
| Total photos stored | Uploads pause at 5,000 photos on listings, about 0.85 GB at 150 KB a photo | `lib/marketplace/limits.js` (`PHOTO_BUDGET.storedMax`) |
| Photo size | Shrunk in the browser to at most 1024 px on the longest side, quality 0.75, about 60 to 150 KB | `lib/marketplace/compress.ts` (`PHOTO_MAX_EDGE`, `PHOTO_QUALITY`) |
| Grid thumbnails | None since PR #162: each one cost a Blob operation. Grid cards show the photo itself, which is now small. Thumbnails stored before #162 are deleted with their photos. | `lib/marketplace/blob-photos.ts` |
| Largest upload | 5 MB per photo. The upload route still accepts an optional thumbnail of up to 256 KB from older clients. | `lib/marketplace/validation.js` (`photoMaxBytes`), `app/marketplace/photos/route.ts` (`THUMB_MAX_BYTES`) |
| Browser and CDN caching | One year. A photo's address never changes, so repeat views cost no transfer. | `lib/marketplace/blob-photos.ts` (`CACHE_SECONDS`) |
| Uploads per student | 20 in any rolling hour, counted even if the photo is deleted later | `lib/marketplace/limits.js` (`UPLOAD_LIMITS.perHour`) |
| Photos waiting for a listing | 5 per student. Unsaved photos are deleted after 1 hour. | `lib/marketplace/limits.js` (`UPLOAD_LIMITS.unattachedMax`, `unattachedTtlMs`) |
| Photos per student | 60 in all (5 per listing, 12 listings) | `lib/marketplace/limits.js` (`UPLOAD_LIMITS.totalMax`) |
| Uploads in progress | 2 per student at once | `lib/marketplace/blob-photos.ts` (`IN_FLIGHT_MAX`) |
| Sold listings' photos | Deleted 15 days after the sale. The cleanup runs from the upload route at most once an hour per server and finds photos through the database, so it costs no list operations. | `lib/marketplace/limits.js` (`PHOTO_RETENTION.soldDays`), `lib/marketplace/cleanup.ts` |
| Upload log | Rows for removed photos are deleted after 31 days, once they no longer count toward the 30-day budget | `lib/marketplace/blob-photos.ts` (`LOG_KEEP_DAYS`) |
| Deleted listings and accounts | Their photos and any old thumbnails are deleted from Blob. Deleting is free. Deleting an account lists the student's Blob folder once, to catch photos from before the upload log. | `lib/marketplace/blob-photos.ts`, `lib/auth/delete-account.ts` |
| Without Blob | Photos stay in server memory: 200 MB in all, 25 MB per student | `lib/marketplace/photos.ts` (`MEMORY_MAX_BYTES`, `MEMORY_MAX_BYTES_PER_STUDENT`) |

Hobby doesn't warn before it blocks Blob. The Marketplace plan says to check the Blob section of the Vercel Usage tab weekly (`docs/modules/marketplace.md:306-307`).

## Neon

GSB OS has three Neon projects: production, preview (a database branch for each preview deployment) and dev (a branch for each teammate who wants one). See `docs/encryption-and-neon.md`, "Setting up Neon".

**Not controlled by code:** the database's storage size and compute time. The plan of each Neon project caps them, and the Neon console shows usage. The repo doesn't record which plan each project is on.

What keeps the tables small:

| Control | Value | File |
|---|---|---|
| Sign-in attempt counts | Deleted once their window has ended | `lib/auth/rate-limit.ts` (`hitLimit`) |
| Sessions | Last 14 days, and end after 7 days unused. Ended sessions are deleted whenever someone signs in, and when a session is refreshed (at most once an hour). | `lib/auth/session.ts` (`SESSION_TTL_MS`, `IDLE_TIMEOUT_MS`, `deleteStaleSessions`) |
| Events sign-up and leave log | Rows older than a day are deleted by the daily cron | `lib/events/limits.ts` (`pruneActionLog`) |
| Events import | At most 300 events saved per source per run | `lib/events/import/limits.js` (`maxEventsPerSource`) |
| Per-student write limits | See "Limits in each module" | Each module's limits file |
| Capped lists | Every list a page shows has a maximum. See "Limits in each module". | Each module's queries |

## Google sign-in

| Control | Value | File |
|---|---|---|
| What GSB OS asks Google for | Only `openid email profile` | `lib/auth/google.ts` (`startSignIn`) |
| Requests to Google per sign-in | 2 (the token and Google's signing keys), each with a 10 second timeout | `lib/auth/google.ts` (`redeemCode`, `verifyIdToken`, `TIMEOUT_MS`) |
| Answers GSB OS didn't ask for | Refused before any request to Google. The attempt cookie expires after 10 minutes. | `lib/auth/google.ts` (`finishSignIn`, `OAUTH_TTL_MS`) |

**Not controlled by code:** GSB OS has no rate limit of its own on Google sign-in. Google's quotas for the client in the Google Cloud project are what would limit it.

The test sign-in for seeded users exists only outside production. It allows 10 attempts per IP address and 5 per email in any 15 minutes, counted in Postgres so the limits hold across servers (`lib/auth/rate-limit.ts`, `LIMITS.signInIp` and `LIMITS.signInEmail`). Passwords longer than 256 characters are refused before any check (`lib/auth/limits.ts`, `PASSWORD_MAX`).

## Claude (Academics summaries)

The summaries are made offline on a laptop by `scripts/academics/summarize_comments.py` and `scripts/academics/summarize_syllabi.py`. The results are committed as files in `data/academics/` and loaded into the database at deploy (`scripts/academics-load.ts`). The website never calls Claude. `package.json` has no Anthropic package, and the Content Security Policy lets the browser connect only to the site itself (`lib/csp.ts`, `connect-src 'self'`). Visitors can't cause any Claude use.

| Control | Value | File |
|---|---|---|
| No API key, so no per-token billing | The scripts remove `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` before every call, so Claude Code uses the signed-in subscription | `scripts/academics/claude_cli.py` (`subscription_env`) |
| Requests at once | 2 by default (`--jobs`) | `summarize_comments.py`, `summarize_syllabi.py` |
| Stop after a number of courses | `--limit N` | Same files |
| Work already done | Courses with a summary are skipped unless `--force` | Same files |
| One request per course | Tools and add-ons are off, so a request only reads its prompt | `scripts/academics/claude_cli.py` (`run_json`) |
| Quality checks | The evaluation judge samples 8 courses per pipeline by default, 2 at a time | `scripts/academics/evals/run_evals.py` |

**Not controlled by code:** the subscription's total usage. The subscription's own usage limits cap it. When a request hits the limit, the script reports it and says to run again later (`summarize_comments.py`, `UsageLimit`).

## Events import cron

Vercel Cron calls `GET /api/cron/import-events` once a day at 13:00 UTC (`vercel.json`) with `CRON_SECRET`. Without the secret, the route does nothing (see `SECRETS.md`). The caps are in `lib/events/import/limits.js` (`IMPORT_LIMITS`) unless noted.

| Control | Value |
|---|---|
| Events saved per source per run | 300, the soonest ones |
| events.stanford.edu | 100 records per page, 30 pages per list |
| www.gsb.stanford.edu | 5 listing pages, 15 event pages |
| Each request | 15 second timeout, 2 MB largest response |
| Requests per site per run | 80, retries and robots.txt included |
| Whole run | 240 seconds, inside the function's 300 |
| Gap between requests | 1 second for events.stanford.edu, 10 seconds for www.gsb.stanford.edu and live.stanford.edu. A site's robots.txt can only make it longer. (`lib/events/import/run.ts`, `MIN_DELAY_SECONDS`) |

When a request cap is reached, that source fails for the run and its stored events stay as they were.

## Limits in each module

All of these are counted in Postgres, so they hold across every server.

### Events

| Limit | Value | File |
|---|---|---|
| Events one user can create | 10 in any rolling 24 hours, admins included | `lib/events/limits.ts` (`ACTION_LIMITS.createPerDay`) |
| Sign-ups and leaves together | 30 per user in any rolling hour (SA-33) | `lib/events/limits.ts` (`ACTION_LIMITS.signupLeavePerHour`) |
| Events a student can share | 20 in any 24 hours, up to 15 dates each | `lib/events/share-event.ts` (`SHARE_LIMITS`) |
| Saved events | 300 upcoming per student | `lib/events/saves.ts` (`SAVE_LIMITS.perUser`) |
| Shared event lists (admin page and API) | 500 KB and 200 events per list | `lib/events/shared-actions.ts`, `app/api/events/share/route.ts` (`MAX_BYTES`), `lib/events/shared-events.ts` (`SHARED_LIMITS.events`) |
| Invite file read when sharing | 1 MB | `lib/events/share-actions.ts` (`MAX_INVITE_BYTES`) |
| Event list | 50 per page | `lib/events/queries.ts` (`EVENTS_PER_PAGE`) |
| Calendar range | 42 days plus 1 hour | `lib/events/queries.ts` (`MAX_CALENDAR_RANGE_MS`) |
| Search | 80 characters, 6 words | `lib/events/search.js` (`SEARCH_MAX`, `MAX_WORDS`) |

### Marketplace

| Limit | Value | File |
|---|---|---|
| Listings for sale at once | 12 per student | `lib/marketplace/limits.js` (`LISTING_LIMITS.activeMax`) |
| New listings | 10 per student in any rolling 24 hours | `lib/marketplace/limits.js` (`LISTING_LIMITS.createPerDay`) |
| Grid | 24 listings per page | `lib/marketplace/store.ts` (`GRID_PAGE_SIZE`) |

Photo limits are under "Vercel Blob".

### Rideshare

Rideshare uses no paid outside service. Its costs are Neon and Vercel. Values are in `lib/rideshare/limits.js` (`RIDE_LIMITS`), `lib/rideshare/validation.js` (`LIMITS`) and `lib/rideshare/store.ts`.

| Limit | Value |
|---|---|
| Rides posted per student | 5 in any rolling 24 hours |
| Upcoming open rides organized per student | 8 at once |
| Rides joined per student | 10 in any rolling 24 hours |
| Browse feed | 100 rides, within the next 60 days |
| Past rides in My rides | 20, within the last 90 days |
| Similar-rides check | 50 rides |
| Join and leave history shown | The latest 50 entries |
| Place fields | 80 characters |
| Notes | 500 characters |
| Group size | 2 to 6 students |
| Time flexibility | 120 minutes |
| Fare | $1,000 |
| How far ahead a ride can be posted | 180 days |

The join limit counts entries in the join and leave history, so leaving a ride doesn't give the slot back. The history table itself has no size cap. Only the part shown is limited to 50 entries. The upcoming lists in My rides have no cap of their own. The posting and joining limits keep them small.

A lock per student stops two requests at once from both getting under a student's limit. A lock per ride protects joining, leaving, closing a ride and saving a flight. Tests against a real Postgres database cover five students racing for the last seat and one student joining many rides at once past the daily limit (`tests/rideshare/concurrency.test.js`). They run only when `DATABASE_URL` is set. The posting limit has no such test.

When a limit is reached, the action is refused with a message. The posting and joining messages say to try again tomorrow, and the open-rides message says to close a ride. The messages don't say exactly when the rolling window frees a slot.

### Academics

| Limit | Value | File |
|---|---|---|
| Reviews | One per student per course. Writing again updates it. 20 to 2,000 characters. | `lib/academics/reviews.ts`, `lib/academics/validation.ts` (`REVIEW_LIMITS`) |
| Bidding tips | 3 per student per course, and 10 per student in any 24 hours across all courses. 10 to 500 characters. | `lib/academics/validation.ts` (`TIP_LIMITS`) |
| Tips shown per course | 50 | `lib/academics/reviews.ts` (`TIPS_SHOWN`) |

### Announcements

Only group leaders and admins can post. Titles are at most 120 characters and bodies at most 4,000. Lists show 20 at a time (`lib/announcements/rules.js`, `TITLE_MAX`, `BODY_MAX`, `PAGE_SIZE`).

## What the code doesn't control

| Cost | What would control it |
|---|---|
| Total Vercel function calls and CPU time | Vercel's Hobby plan limits. Watch the Vercel Usage tab. |
| Neon storage and compute | Each Neon project's plan. Watch the Neon console's usage page. |
| Blob use beyond the guards above | Hobby blocks Blob at its limits. Check the Vercel Usage tab weekly. |
| Google sign-in volume | Google's quotas for the client in the Google Cloud project |
| Claude use | The subscription's own usage limits |
| GitHub Actions minutes | The 10-minute timeout per job, then the GitHub account's billing settings |
