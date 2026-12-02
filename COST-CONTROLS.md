# COST-CONTROLS.md

## Services

- Vercel Hobby: free plan with usage limits.
- Neon: database storage and compute limits.
- Vercel Blob: 1 GB storage and 2,000 advanced operations per month.
- Claude: personal subscription used outside the website.

## AI costs

- No live AI calls from the website.
- No Anthropic API key or per-token API billing.
- Summaries generated locally and stored as JSON.
- Two parallel jobs by default.
- --limit controls the number of courses processed.
- Previously processed courses are skipped unless --force is used.

## Marketplace photos

- Maximum 1,800 upload operations every 30 days.
- Remaining 200 operations reserved for account deletions.
- After 900 operations, new listings are limited to two photos instead of five.
- Maximum 5,000 stored photos, estimated at 0.85 GB.
- Images compressed in the browser to 1024 pixels, with quality set to 0.75.
- No separate grid thumbnails.

## Limits per student

| Module | Limits |
|---|---|
| Marketplace | 12 active listings, 10 new listings/day, 20 uploads/hour |
| Rideshare | 5 rides posted/day, 10 rides joined/day, 8 open rides |
| Events | 10 events/day, 30 sign-ups or leaves/hour |
| Academics | 1 review/course, 3 tips/course, 10 tips/day |

## Automatic events import

- Runs once a day at 13:00 UTC.
- Function timeout: 300 seconds.
- Internal time budget: 240 seconds.
- Maximum 300 events per source.
- Maximum 80 requests per website.
- GitHub Actions jobs also have a 10-minute timeout.

## Remaining limitations

- No application-level cap on total website traffic.
- No cap on Neon storage or compute.
- No cap on Google login volume or Claude subscription usage.
- Neon plan needs confirmation.
- Vercel usage needs to be checked manually every week.
- No automatic warning before reaching the Blob limit.
