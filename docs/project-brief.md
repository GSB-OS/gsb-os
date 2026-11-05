# Project brief (current plan)

This is the team's current plan and the source of truth. The longer original
planning doc is in [`team-strategy-original.md`](team-strategy-original.md);
where the two disagree, this file wins (see [Differences](#differences-from-the-original-strategy-doc)).

## 1. What we are building

An MBA student ecosystem: one website that covers what a Stanford MBA student
needs across the two-year program, replacing the scattered Slack channels,
Google Docs and group emails.

Students log in with their Stanford email and get a **home dashboard** plus
**five modules**:

| Module | What it does |
|---|---|
| **Announcements** | Club and group leaders post updates; students follow groups. |
| **Academics** | Course catalog with student reviews, ratings, professor pages and bidding tips. |
| **Events** | Calendar of academic, social and sports events with sign-up and capacity. |
| **Marketplace** | Students buy and sell from each other; contact by Stanford email. |
| **Rideshare** | Students post and join rides to the airport, Tahoe trips and off-campus events. |

**Stack:** Next.js on Vercel, Postgres on Neon, using the login, password
screening and encryption approach from A10.

**Never stored:** grades, financial data, phone numbers.

## 2. Goal for the Week 8 check-in

- A deployed site on Vercel where all five of us can sign up with a Stanford
  email and log in, with the shared layout and navigation in place and a seeded
  database.
- Two features working end to end **on the live site**:
  - **Academics:** browse the course catalog and post a review.
  - **Marketplace:** create a listing and see it in the public grid.
- Announcements, Events and Rideshare each have **at least a stub page merged
  to `main`** so the full navigation can be demonstrated.

## 3. Who owns what

| Person | Area | First work |
|---|---|---|
| **Yerbatyr** | Foundation + Home + Announcements | Repo setup, Neon databases, Vercel deployment, gitleaks hooks, login and roles (`student` / `group_leader` / `admin`), shared layout, seed script. Then the home dashboard and the Announcements module. |
| **Bruno** | Academics | Course catalog with search, course pages, student reviews and 1–5 ratings, professor pages, bidding tips. |
| **Arjun** | Marketplace | Listings with photos, categories and price, mark as sold, contact-seller link, my-listings page. |
| **Wakaba** | Rideshare | Post a ride (destination, date/time, seats), browse and join rides, my-rides page, driver can close a ride. |
| **Alejandro** | Events and Calendar | Event creation by leaders, listing by category, month and week calendar views, sign-up with capacity and waitlist, my-events page. |

Each person owns their module's database tables, pages and tests, on their own
branch. **Changes to the shared types file (`lib/types.ts`) are announced to
the group before they are made.**

## 4. Staying in touch

- One group chat (WhatsApp/iMessage) for everything day to day. A pinned
  message holds the roles table and the current preview link.
- Expected response time: within 4 hours during the day; by the next morning
  for anything sent at night.
- Anything that blocks someone else (a shared schema change, a broken `main`)
  is flagged **"BLOCKER"** and answered within the hour.

## 5. Coordinating work

- Two 15-minute standups a week (Monday and Thursday): what shipped, what's
  blocked, any requests to change the shared schema.
- Everyone works on their own feature branch and opens **small PRs** as soon as
  something works.
- Every PR gets **one review from an assigned teammate** before merging.
  `main` is protected; nobody pushes to it directly.
- The "ready by" date for each task is set at the standup where it is assigned.
  A task is **ready when its PR is merged and the feature works on the preview
  deployment**, not just locally.
- The foundation owner deploys a preview after each merge and to production
  every Friday, so everyone can click through each other's work.

## 6. Handling problems

- **Stuck for more than an hour:** post in the chat with what you tried. Your
  assigned reviewer pairs with you at the next opportunity rather than waiting
  for a standup.
- **Likely to miss a deadline:** tell the group as soon as you know and agree a
  new plan, usually trimming the module to its minimum (one working page)
  rather than delaying everyone.
- **Disagreements:** quick discussion in the chat. If there's no agreement
  within a day, go with the simpler option for v1 and put the other idea on the
  v2 list.
- **Ask the shepherd** when a blocker has stalled someone for more than two
  days, when we can't agree on a technical direction after trying, or if a
  teammate has gone silent for a week.

## Differences from the original strategy doc

The original doc was written before the final split. The brief above replaces
it on these points:

- **Modules.** Rideshare is in v1. The MBA1 Onboarding hub (document library,
  checklist, FAQ) is **out of v1**; treat it as a v2 idea.
- **Roles.** Announcements/Groups is no longer a separate role; Yerbatyr owns
  it along with Foundation and Home. Arjun owns Marketplace only (no
  Onboarding). Wakaba owns the new Rideshare module.
- **Phone numbers.** The original allowed a phone number a student typed into
  their own listing. The current rule is stricter: **no phone numbers stored
  anywhere.** Contact is by Stanford email.
- **Reviewer pairings.** The original table paired reviewers by the old roles
  (e.g. Academics reviews Events, Events reviews Academics). The new pairings
  haven't been written down yet. Fill them in here once agreed.

Everything else in the original doc still applies: the tech foundation (three
Neon projects, A10 auth, `@stanford.edu` / `@gsb.stanford.edu` only, encrypted
sensitive fields, images in Vercel Blob not the database), the data rules,
branching and PR rules, the definition of done and the risk plan.

## Open items

- [ ] Reviewer pairings for the five owners
- [ ] Final deadline and presentation date; real dates for the Week 8 check-in
- [ ] App name and domain (a `vercel.app` subdomain is fine)
- [ ] Whether `@gsb.stanford.edu` addresses exist for our cohort, or only `@stanford.edu`
- [ ] Rideshare data rules and tables (not covered by the original doc)
