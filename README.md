# GSB OS

GSB OS is one website for Stanford MBA students. It brings course research,
events, club announcements, a marketplace and rideshares into one place for the
two years of the MBA.

The live site is https://gsb-os-one.vercel.app. Opening it while signed out
shows the landing page at `/about`, which explains what each module does and
how to sign in. Signing in needs a Stanford account.

## Project overview

Visitors who aren't signed in see the landing page (`/about`). It shows what
the site offers, what the home page looks like and how student data is
handled, with a "Sign in" button. After signing in, students land on a home
dashboard that shows the latest from each module. There are five modules, and each student on the team owns one of them.

| Module | Owner | What students can do |
|---|---|---|
| Announcements and home dashboard | Yerbatyr | Read the announcements feed, follow groups, and see each module's latest items on the home page. Group leaders and admins post announcements. |
| Academics | Bruno | Browse the MBA course catalog. Course pages show official evaluation scores, AI summaries of student comments and syllabi, how the course is graded and its assignments. Students can plan courses for both years, look up professors and the academic calendar, find courses across the street, and post a 1 to 5 review and bidding tips on each course. Professor pages show the reviews that name that professor. Reviews and tips appear without the author's name. |
| Events | Alejandro | Browse and search events in a list or in a month or week calendar, save events with a star, sign up or join a waitlist before the sign-up deadline, and add events to a personal calendar. Students can share an event from an MBA blast, CareerHub or elsewhere. Group leaders create, edit and cancel events for the groups they lead. Stanford events are imported once a day. |
| Marketplace | Arjun | Post an item for sale with photos, browse listings, edit or delete a listing, mark it as sold, see a listing's past prices, and see your own listings in one place. |
| Rideshare | Wakaba | Post a ride, browse and filter rides, join or leave a ride, see your own rides, and email everyone on a ride. |

Yerbatyr also owns the foundation that every module uses. That covers sign-in,
the three roles (student, group leader and admin), the shared header and
footer, the database and its migrations, and the seed script. Students can
delete their account, which deletes their data in every module.

The [Docs](#docs) section at the end lists where the plans, design system and
course deliverables live.

## Run it on your own computer

These steps take a few minutes. They use a local database that lives in
the project folder, so you don't need to install or sign up for a database
service. You don't need any of the team's secrets either.

### What you need

- macOS or Linux. On Windows, use WSL (Windows Subsystem for Linux), because
  the script that installs the secret-scanning git hooks only has builds for
  macOS and Linux.
- Node.js 24.7 or later, which comes with npm. `package.json` asks for this
  version. GitHub Actions uses Node 24, and these steps were last checked with
  Node 26.13 and npm 11.20. Check your version with the command below.

  ```bash
  node --version
  ```

- Git.
- curl, tar and sha256sum. macOS and most Linux systems already have them.
  `npm install` uses them to download gitleaks, the secret scanner.
- Access to the GitHub repository. GSB-OS/gsb-os is private, so ask the team
  to add your GitHub account before you clone it.

### 1. Clone the repository

```bash
git clone https://github.com/GSB-OS/gsb-os.git
```

```bash
cd gsb-os
```

If you use the GitHub CLI, `gh repo clone GSB-OS/gsb-os` does the same thing.

### 2. Install packages

```bash
npm install
```

This installs the packages and then runs the `prepare` script. That script
downloads gitleaks 8.30.1 into `.tools/` and turns on the git hooks in
`.githooks/`, which scan every commit and push for secrets. When it works, it
prints a line that starts with `gitleaks 8.30.1 installed`.

If it prints a warning that the gitleaks git hooks are not installed instead,
the download failed. Once you are online, run this command.

```bash
npm run hooks:install
```

### 3. Create .env.local

The app reads its settings from `.env.local`, which git ignores. Start from the
example file, which lists every variable with a comment.

```bash
cp .env.example .env.local
```

Every line in the copy starts commented out. Open `.env.local` in an editor,
find `SEED_USER_PASSWORD=` and `SEED_ALLOWED=`, delete the `# ` in front of
each one and fill them in like this.

```text
SEED_USER_PASSWORD=replace-with-your-own-phrase
SEED_ALLOWED=1
```

`SEED_USER_PASSWORD` is the password the seed script gives the test users, and
you choose it. Pick three or four words joined by hyphens that you don't use
for anything else. Treat it as a secret. Keep it in `.env.local` and out of
commits, issues and chat. The seed script rates it with zxcvbn and stops with a
message if it scores below 3 out of 4. zxcvbn is a password-strength checker
that scores passwords from 0 to 4.

Those are the only two variables you need locally.

| Variable | Locally | What it does |
|---|---|---|
| `SEED_USER_PASSWORD` | Required | The password for the seeded test users. Without it, they are created with no password and you can't sign in as them. |
| `SEED_ALLOWED` | Required, set to `1` | `npm run db:seed` refuses to run without it. This guard keeps test users out of the production database. |
| `DATABASE_URL` | Optional | A Postgres connection string. Leave it unset to use the local database in `.data/`. See [Use your own Postgres](#use-your-own-postgres). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional | Turn on "Sign in with Google". They need your own OAuth client in Google Cloud. Without them, the sign-in page says Google isn't set up and links to the test sign-in. |
| `BLOB_READ_WRITE_TOKEN` | Optional | Stores Marketplace photos in Vercel Blob, Vercel's file storage. Without it, the app keeps photos in memory and they disappear when the server restarts. It isn't in `.env.example` yet. |
| `ENCRYPTION_MASTER_KEY`, `EMAIL_INDEX_KEY` | Leave unset | Encrypt students' emails and names. Locally the app uses fixed development keys, and it refuses those keys on Vercel. |
| `RIDESHARE_ENCRYPTION_KEY` | Leave unset | Encrypts Rideshare fields. Locally the app creates a random key in `.data/`. |
| `APP_URL`, `CRON_SECRET`, `EVENTS_SHARE_SECRET`, `PRODUCTION_DATABASE_HOST` | Leave unset | Used by the deployed site. The comments in `.env.example` explain each one. |

### 4. Set up the database

With no `DATABASE_URL`, the app uses PGlite, a full Postgres that runs inside
Node and keeps its files in `.data/pglite/`. Only one process can open it at a
time. If `npm run dev` is running, stop it with Ctrl+C before you run any of
the commands in this step.

Create the tables.

```bash
npm run db:migrate
```

Add the test users, three groups, five sample events and five sample
announcements. You can run it again at any time. Each run replaces the sample
events and announcements with fresh ones dated from today.

```bash
npm run db:seed
```

Load the Academics course data. It reads the course catalog, professors,
evaluation scores, comment summaries and syllabus facts from the files in
`data/academics/` and `prototype/data/academics/`.
You can run it again at any time, and it never changes student reviews or tips.

```bash
npm run academics:load
```

The Marketplace and Rideshare pages start empty. These two optional commands
add three sample listings and six sample rides from the test users.

```bash
npm run marketplace:seed
```

```bash
npm run rideshare:seed
```

### 5. Start the app

```bash
npm run dev
```

Open http://127.0.0.1:3000 in a browser. While you're signed out, it shows the
landing page (`/about`). Sign in as described in step 6 to reach the home
dashboard. The first visit to each page takes a few seconds while Next.js compiles
it. Stop the server with Ctrl+C.

If another program already uses port 3000, pick another port like this.

```bash
npm run dev -- -p 3001
```

### 6. Sign in locally

The live site signs students in with Google only. Locally, use the test sign-in
page at http://127.0.0.1:3000/sign-in/test. The normal sign-in page also links
to it with "sign in as a test user". Enter one of the addresses below and the
`SEED_USER_PASSWORD` from your `.env.local`.

| Email | Name | Role |
|---|---|---|
| `test.student@stanford.edu` | Sam Rivera | Student |
| `test.leader@stanford.edu` | Jordan Lee | Group leader, who can post announcements and events for the groups they lead |
| `test.admin@stanford.edu` | Taylor Kim | Admin |

The seed also creates `test.student2@stanford.edu` through
`test.student5@stanford.edu` as extra students with the same password.

The test sign-in works only for users the seed script created, and only in
local development and on preview deployments. To change the password, edit
`.env.local`, stop the server and run `npm run db:seed` again.

### 7. After you pull new changes

New code can add database tables. When a page shows "Something went wrong on
our side" after a pull, the local database is usually missing a new
migration. Stop `npm run dev` with Ctrl+C, apply the new migrations, and start
the app again.

```bash
npm run db:migrate
```

`npm run db:migrate` applies only the migrations your database doesn't have
yet, so it's safe to run after every pull.

### Use your own Postgres

To use your own Postgres database (for example a free dev database on Neon, a hosted Postgres service), add
its connection string to `.env.local` as `DATABASE_URL`. A database on another
machine must have `?sslmode=require` at the end of the string so the connection
is encrypted, and the app refuses it otherwise. Then run step 4 again. Never
commit or paste a real connection string.

## Tests

### Unit tests

```bash
npm test
```

This runs two scripts in order. `npm run test:unit` runs every module's unit
tests in `tests/` with Node's built-in test runner. `npm run test:db` runs three
database race tests for Events and Rideshare. They need a real Postgres in
`DATABASE_URL`, where they work in a throwaway schema that they drop
afterwards. Without `DATABASE_URL` they show as skipped.

To run one module's tests, pass its folder to Node's test runner.

```bash
node --test tests/academics/
```

### End-to-end accessibility tests

The end-to-end tests use Playwright, a tool that drives a real browser.
Download its Chromium browser once.

```bash
npx playwright install chromium
```

Stop `npm run dev` first, then run the tests.

```bash
npm run test:e2e
```

The tests start their own server on port 3508 against the local database in
`.data/`, so that port must be free. Before they start, they run
`db:migrate`, `db:seed` and `academics:load`, which also resets the sample
events and announcements. They read `SEED_USER_PASSWORD` from `.env.local`, sign
in as the student, group leader and admin, and check the pages with axe, an
automated accessibility checker. axe looks for problems with WCAG 2.2 AA, the
web accessibility standard, at phone and desktop width and in dark mode. The HTML
report goes to `playwright-report/`.

### Checks on GitHub

On every pull request and every push to `main`, GitHub Actions runs gitleaks
over the full history and runs `npm audit` on the production dependencies.

## How the live site is deployed

The site runs on Vercel with Postgres on Neon. Production and the preview
deployments each have their own database and their own encryption keys, which the team makes
with `npm run keys:generate` and stores in Vercel.
[`docs/encryption-and-neon.md`](docs/encryption-and-neon.md) explains the setup.

For each deploy, Vercel runs `npm run vercel-build`. It applies any new
migrations, loads the Academics course data and then builds the app, so every
deploy has the current course catalog. Vercel Cron calls the Events import once
a day. You can run the same import by hand with `npm run events:import`.

## Data rules

- The site never stores grades, GPA, transcripts, bids, financial data, home
  addresses or phone numbers. Students contact each other by Stanford email
  only.
- Course evaluations, comments, syllabi and data from Carta, Stanford's course
  planning site, come from systems that need a Stanford login. The raw exports stay on the Academics owner's machine
  and are never committed. The repository holds only course-level totals and AI
  summaries, which only signed-in students can see. The
  [data runbook](docs/modules/academics-data-runbook.md) explains how to
  refresh them each term.
- Secrets live in `.env.local` and in Vercel, never in code. See
  [`SECRETS.md`](SECRETS.md).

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
| [`SECURITY-AUDIT.md`](SECURITY-AUDIT.md) | The AI security audit, with each finding filed as a GitHub issue labeled `security` |
