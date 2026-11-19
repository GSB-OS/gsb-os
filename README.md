# GSB OS

An all-in-one site for Stanford MBA students to discover courses and events,
share announcements, buy and sell, and coordinate rides through the two years
of the MBA. Students sign in with a Stanford email. Built by five students for
CS193V.

**Live site: https://gsb-os-one.vercel.app** (sign in with a Stanford email).
Vercel builds a preview for each pull request, but on our current plan it
only deploys commits by the project owner. Other previews show "Deployment was
blocked" until we fix it.

## What's on main

| Module | Owner | State |
|---|---|---|
| Foundation: sign-in, roles, shared layout, database | Yerbatyr | Stanford-email sign-up, verified by an emailed link, and sign-in with screened passwords, three roles, the shared header and footer, migrations and a seed script that refuses to run against production. Sign-in and sign-up have attempt limits, and sessions end after 7 days unused. Each student's email and name are encrypted with their own key. Students can delete their account, which deletes their data in every module |
| Academics | Bruno | Course catalog, course pages with AI summaries of student comments and syllabi, the course planner, GSBGEN 390, across-the-street courses, the academic calendar and professor pages, all behind sign-in. Students post a 1–5 review and bidding tips on each course page, shown without their name, and catalog cards show the student rating |
| Events | Alejandro | Event list, event pages, create, edit and cancel, sign-ups with a waitlist, month and week calendar, My events, Add to calendar and a daily import of Stanford events, with creation and import limits. Group leaders post only for the groups they lead |
| Marketplace | Arjun | Listing grid, create, edit, mark as sold, delete and My listings, stored in Postgres. Photos are kept in memory until Vercel Blob is set up |
| Rideshare | Wakaba | Browse and filter rides, post a ride, join or leave, My rides and Email all riders. Destinations, notes, fares and flights are encrypted, and a rider's flight is shown only to them and the organizer. Needs `RIDESHARE_ENCRYPTION_KEY` in each Vercel environment |
| Announcements and home dashboard | Yerbatyr | Announcements feed, groups to follow, posting for group leaders and admins, and a home dashboard with each module's latest |

## Run it locally

You need Node 24.7 or later. The app uses a local Postgres (PGlite) stored in
`.data/`, so there's nothing else to install.

1. Install packages and the gitleaks hooks. The hooks check every commit and
   push for secrets, and each clone needs them once.

   ```bash
   npm install
   npm run hooks:install
   ```

2. Create `.env.local` (git ignores it) with a password for the seeded test
   users, and `SEED_ALLOWED=1` so the seed script may run on this database.
   Pick a short phrase you don't use anywhere else. `.env.example` lists every
   variable.

   ```bash
   printf 'SEED_USER_PASSWORD=your-own-test-phrase\nSEED_ALLOWED=1\n' > .env.local
   ```

3. Create the tables, add the test users and sample events, and load the
   course data.

   ```bash
   npm run db:migrate
   npm run db:seed
   npm run academics:load
   ```

4. Start the app and sign in at http://127.0.0.1:3000 as
   `test.student@stanford.edu`, `test.leader@stanford.edu` or
   `test.admin@stanford.edu` with the password from step 2.

   ```bash
   npm run dev
   ```

   To try signing up, use any `@stanford.edu` address. With no email service
   set up locally, the link that finishes sign-up is printed in the
   `npm run dev` console as `Dev: verification link for ...`. Open it and
   enter the password you chose.

To use your own Neon dev database instead of PGlite, add its connection string
to `.env.local` as `DATABASE_URL` (it must end in `?sslmode=require`) and run
step 3 again. Never commit or paste a real connection string.

Locally, the encryption keys fall back to fixed dev keys, so there's nothing to
set. Preview and production each have their own `ENCRYPTION_MASTER_KEY` and
`EMAIL_INDEX_KEY` in Vercel, made with `npm run keys:generate`. See
`docs/encryption-and-neon.md`.

Vercel runs `npm run vercel-build`, which applies pending migrations before
`next build`. After a deploy that adds Academics data, run
`npm run academics:load` once against that environment's database.

Sign-up emails go through Resend. Production and preview need
`RESEND_API_KEY` and `MAIL_FROM` in Vercel (and optionally `APP_URL`); without
them, sign-up shows "We can't send email right now" instead of creating
accounts nobody can finish. See `.env.example`.

`npm run events:import` pulls the latest Stanford events once. In production
Vercel Cron runs it daily, which needs `CRON_SECRET` set in Vercel.

## Tests

```bash
npm test
```

It runs the unit tests for every module with Node's test runner, then one
database race test for Events that runs only when `DATABASE_URL` points at a
real Postgres.

```bash
npx playwright install chromium   # once
npm run test:e2e
```

The end-to-end tests sign in as each seeded role and check every page for
WCAG 2.2 AA problems with axe, at phone and desktop width and in dark mode.
`sign-up.spec.ts` signs up a new student and finishes from the emailed link,
which the dev server saves in `tests/e2e/.outbox/` (`MAIL_DEV_OUTBOX`, ignored
in production and on Vercel).
They run against a local database only. GitHub Actions also runs gitleaks over
the full history and `npm audit` on every pull request.

## Data rules

- No grades, GPA, transcripts, bids, financial data, home addresses or phone
  numbers, anywhere. Students contact each other by Stanford email only.
- Course evaluations, comments, syllabi and Carta data come from systems that
  need a Stanford login. The raw exports stay on the Academics owner's machine
  and are never committed. The repo holds only course-level aggregates and AI
  summaries, shown only to signed-in students. The
  [data runbook](docs/modules/academics-data-runbook.md) explains how to
  refresh them each term.
- Secrets live in `.env.local` and in Vercel, never in code. See `SECRETS.md`.

The full rules for people and coding agents are in [`CLAUDE.md`](CLAUDE.md).

## Docs

| Doc | What it covers |
|---|---|
| [`docs/project-brief.md`](docs/project-brief.md) | The current plan, scope, owners and how the team works |
| [`docs/team-strategy-original.md`](docs/team-strategy-original.md) | The original strategy, tech rules, workflow and definition of done |
| [`docs/modules/`](docs/modules/) | Each module's plan, tables, pages and phases |
| [`design-system/README.md`](design-system/README.md) | Brand, logos, voice and writing, color, type and components |
| [`CLAUDE.md`](CLAUDE.md) | Context and hard rules for AI coding agents |
| [`docs/encryption-and-neon.md`](docs/encryption-and-neon.md) | How students' data is encrypted, key rotation, and the Neon and Vercel setup |
| [`docs/accessibility/`](docs/accessibility/) | Contrast results and the usability heuristics review |

### Checkpoint 1

| Doc | What it covers |
|---|---|
| [`PROGRESS.md`](PROGRESS.md) | What we built, changes from the proposal, blockers and next steps |
| [`TECHNICAL.md`](TECHNICAL.md) | Main pieces, tools, stored data, secrets and open questions |

### Checkpoint 2

| Doc | What it covers |
|---|---|
| [`SECRETS.md`](SECRETS.md) | Every secret, where it's stored and how we rotate it |
| [`ENCRYPTION.md`](ENCRYPTION.md) | How user data is protected at rest and in transit |
| [`COST-CONTROLS.md`](COST-CONTROLS.md) | The services we pay for or depend on, their limits and our controls |
| [`AI-EVALS.md`](AI-EVALS.md) | How we evaluate the Claude summaries of comments and syllabi |
| [`AI-SAFETY.md`](AI-SAFETY.md) | How the Claude pipeline is protected against prompt injection |
| [`AI-CONSENT.md`](AI-CONSENT.md) | What goes to Claude, Anthropic's data policies and how students are told |
| [`SECURITY-AUDIT.md`](SECURITY-AUDIT.md) | The AI security audit. Each finding is a GitHub issue labeled `security` |
