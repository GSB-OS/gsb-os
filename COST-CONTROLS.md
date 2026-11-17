# Cost Controls

Our main services are Neon, Vercel, Vercel Blob, Pwned Passwords, and Claude.

For reference, the free plans include:
- Neon: 1 GB storage and 100 CU-hours per project per month.
- Vercel Hobby: 1 million function invocations and 4 CPU-hours per month.
- Vercel Blob: 1 GB storage and 10 GB transfer per month.
- Pwned Passwords: free API, with no published rate limit.
- Claude: subscription-based usage limits. We use it offline, so website users cannot trigger AI costs.

We still need to confirm which plans our project uses.

We already limit form lengths. Marketplace PR #34 adds a limit of 5 photos of 5 MB each.

We plan to introduce:
- Sign-up: 5 attempts per IP per hour.
- Sign-in: 10 attempts per IP per 15 minutes.
- Listings: 10 per user per day.
- Results: 50 items per page.
- Unattached photos: delete after 24 hours.

Users exceeding limits will receive a message explaining when they can retry. These controls are not implemented yet (issue #43).

We also plan to monitor spending in Neon and Vercel and enable alerts where available. Rate limiting sign-ups will also reduce unnecessary Pwned Passwords requests.
