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

Rideshare does not use paid external APIs. Its infrastructure costs are Neon for PostgreSQL database hosting and Vercel for application hosting.

Rideshare enforces usage limits in application code to reduce abuse and control resource consumption.

| Limit | Enforced value |
|---|---|
| Rides posted per student | 5 per rolling 24 hours |
| Open rides organized per student | 8 simultaneously |
| Rides joined per student | 10 per rolling 24 hours |
| Browse feed | Maximum 100 rides within the next 60 days |
| Past rides | Maximum 20 rides within the last 90 days |
| Similar-rides check | Maximum 50 rides |
| Join/leave history displayed | Most recent 50 entries |
| Place fields | Maximum 80 characters |
| Notes | Maximum 500 characters |
| Group size | 2–6 students |
| Time flexibility | Maximum 120 minutes |
| Fare | Maximum $1,000 |
| Advance booking | Maximum 180 days |

The posting and joining limits use rolling 24-hour windows rather than resetting at midnight. The join limit counts entries in the join/leave history, so leaving a ride does not reset the count. The history table itself has no storage cap; only the displayed history is limited to the most recent 50 entries.

A per-student database lock protects student-level limits against simultaneous requests. Ride-row locks protect joining, leaving, closing rides, and flight-related operations.

Real-PostgreSQL concurrency tests require `DATABASE_URL` and are skipped when it is not configured. The tests cover five students competing for the last available seat and simultaneous requests attempting to exceed the join limit. The posting limit is enforced in application code but has no corresponding simultaneous-request test.

The upcoming My Rides lists currently have no hard query-result cap. Their size is constrained indirectly by the posting and joining limits.

When a usage limit is reached, the application prevents the action and displays an error. Posting and joining limits tell users to try again tomorrow. The open-rides limit instead tells users to close a ride. These messages do not calculate the exact time a rolling 24-hour window will reset.

These limits are implemented for Rideshare. Other modules may have different cost controls or outstanding implementation work.
