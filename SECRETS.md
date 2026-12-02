# Secrets

This file lists every secret and credential GSB OS uses: what it's for, where it lives, who holds it, how to rotate it and what a leak would expose. It gives names only. No secret value is written in this repo.

## Where secrets live

- **Deployed sites.** Each secret is an environment variable in the Vercel project, set separately for Production and Preview. The database URL and the encryption keys are marked Sensitive in Vercel (`docs/encryption-and-neon.md`, "Keys" and "Setting up Neon").
- **Laptops.** Each teammate keeps local values in `.env.local`. Git ignores every `.env*` file except `.env.example` (`.gitignore:13-14`), which lists the variable names with empty values.
- **Local development needs no real secrets.** Without `DATABASE_URL`, the app uses PGlite, a Postgres database that runs inside the app and keeps its files in `.data/` (also gitignored). The student-data keys fall back to fixed dev keys that are public on purpose and protect only made-up seed data. Rideshare creates a random key in `.data/` the first time it needs one. Both fallbacks refuse to run on Vercel or in production (`lib/crypto/keys.ts:46-51`, `lib/rideshare/crypto.ts:88-104`).
- **GitHub.** The CI workflow reads no GitHub secrets. It runs with read-only access to the repository and doesn't keep the checkout token (`.github/workflows/security.yml`).

## Who holds them

Yerbatyr owns the Vercel project, the Neon databases and production deploys (`CLAUDE.md`, module ownership). The production and preview credentials and encryption keys are known only to him (`docs/team-strategy-original.md:74`). The key generator tells whoever runs it to keep a copy of the keys in the team's password manager (`scripts/generate-keys.ts:9-10`). Each teammate holds only the values in their own `.env.local`.

## How secrets are kept out of git

- **Hooks on every clone.** `npm install` runs `.githooks/install-gitleaks.sh` (the `prepare` script in `package.json`). It downloads gitleaks 8.30.1, checks the download against a pinned SHA-256 checksum and turns on the hooks in `.githooks/`. `npm run hooks:install` does the same by hand.
- **Pre-commit hook.** It scans the staged changes with gitleaks and blocks the commit if it finds a credential (`.githooks/pre-commit`).
- **Pre-push hook.** It scans every commit being pushed, including ones a later commit tried to undo (`.githooks/pre-push`).
- **File names.** Both hooks also block files whose names say they hold secrets, such as `.env.local` or `*.pem`, whatever the file contains (`.githooks/check-paths.sh`). Gitleaks skips empty and binary files, so this check covers them.
- **Project rules.** `.gitleaks.toml` adds to gitleaks' built-in rules. It flags Postgres connection strings that contain a password, blocks secrets files by name and blocks Stanford-internal exports.
- **CI secret scan.** A skipped hook can't let a secret through unnoticed. `.github/workflows/security.yml` runs the same pinned gitleaks over the full git history, plus the file name check, on every pull request and every push to `main`.
- **Missing gitleaks.** If gitleaks isn't installed, the hooks stop the commit or push and say how to install it (`.githooks/lib.sh`).

## Secrets the app reads

| Secret | What it's for | Where it lives | Who holds it |
|---|---|---|---|
| `DATABASE_URL` | The Postgres connection string, including its password | Vercel Production, Vercel Preview (added by Neon's Vercel integration), each teammate's `.env.local` | Yerbatyr for production and preview. Each teammate for their own dev database. |
| `DATABASE_URL_UNPOOLED` | Neon's direct connection string, used only by migrations when it's set (`scripts/db-migrate.ts:11`) | Same as `DATABASE_URL` | Same as `DATABASE_URL` |
| `ENCRYPTION_MASTER_KEY` | Encrypts each student's own data key, which encrypts their name and email | Vercel Production and Preview, a different key in each | Yerbatyr, with a copy in the team's password manager |
| `ENCRYPTION_MASTER_KEY_PREVIOUS` | Only during a rotation: the old master keys, so data keys written under them can still be read | Vercel, only while rotating | Yerbatyr |
| `EMAIL_INDEX_KEY` | Key for the keyed hash used to look students up by email, and for the hashed IP addresses and emails in the sign-in attempt limits | Vercel Production and Preview, a different key in each | Yerbatyr, with a copy in the team's password manager |
| `RIDESHARE_ENCRYPTION_KEY` | Master key for Rideshare's encrypted ride fields | Vercel Production and Preview (planned, see below), optional in `.env.local` | Wakaba (Rideshare) and Yerbatyr (Vercel) |
| `RIDESHARE_ENCRYPTION_KEY_PREVIOUS` | Only during a rotation: the old Rideshare key | Vercel or `.env.local`, only while rotating | Same as above |
| `GOOGLE_CLIENT_SECRET` | Lets the server redeem a Google sign-in code for the student's identity | Vercel Production, optional in `.env.local` with a dev client | Yerbatyr (Vercel). The repo doesn't record which teammate owns the Google Cloud project. |
| `GOOGLE_CLIENT_ID` | Names GSB OS's Google sign-in client. It's public: it appears in the address the browser is sent to at Google. | Same as the secret | Same as the secret |
| `BLOB_READ_WRITE_TOKEN` | Read and write access to the Vercel Blob store that holds Marketplace photos | Vercel Preview and Production, added by Vercel when the store is connected (`docs/modules/marketplace.md:256-262`) | Yerbatyr, whose Vercel team owns the store `gsb-os-photos` (`docs/modules/marketplace.md:291-292`) |
| `CRON_SECRET` | Bearer token Vercel Cron sends to the daily Events import, `/api/cron/import-events` | Vercel project environment variables | Yerbatyr (Vercel) |
| `EVENTS_SHARE_SECRET` | Bearer token for `POST /api/events/share`, which saves a JSON list of shared events. Unset, the route is off. | Vercel, only if the route is used | Yerbatyr (Vercel). The repo doesn't record whether it is set anywhere. |
| `SEED_USER_PASSWORD` | Password for the seeded test users at `/sign-in/test`, in dev and preview only | Each teammate's `.env.local`, and the one-time file used to seed preview | Each teammate for dev. Yerbatyr for preview. |

### Database URL

- **Rotate:** Yerbatyr resets the database password in the Neon console, updates the value in Vercel and redeploys. A teammate whose dev URL leaks does the same for their own branch and `.env.local`. If the URL was pushed, the password has to be reset and the commits that contain it rewritten. A new commit that deletes it leaves it in the history (`.githooks/pre-push`).
- **If it leaks:** the holder can read and change that environment's whole database. Students' names and emails stay encrypted, because their keys live in Vercel. Rideshare's ride details are encrypted the same way. Events, Marketplace listings and course reviews are stored as plain text (`ENCRYPTION.md`).

### Student-data keys: `ENCRYPTION_MASTER_KEY` and `EMAIL_INDEX_KEY`

- **Made with** `npm run keys:generate -- production` (or `preview`). It writes both keys to `.data/keys-<environment>.env` and never prints them. After adding them to Vercel and the password manager, the file is deleted (`scripts/generate-keys.ts`).
- **Rotate the master key:** set the new key as `ENCRYPTION_MASTER_KEY`, put the old one in `ENCRYPTION_MASTER_KEY_PREVIOUS` and deploy. The build runs `db:migrate`, which re-encrypts every student's data key under the new master key. Then remove the old key (`docs/encryption-and-neon.md`, "Rotating the master key").
- **Rotate the email index key:** the repo has no procedure for this. Every stored email lookup hash is made with this key, so changing it without recomputing those hashes would stop existing accounts from being found by email.
- **If the master key leaks:** someone who also has a copy of the database could decrypt every student's name and email in that environment. The key alone reveals nothing.
- **If the email index key leaks:** someone who also has a copy of the database could test whether a given email has an account, and recover the IP addresses and emails in the sign-in attempt limits by hashing likely values (`lib/auth/rate-limit.ts:36-42`).
- **If the master key is lost:** every student's name and email in that environment is lost with it. This is why the password manager copy matters.

### Rideshare keys

Rideshare encrypts destinations, leaving-from areas, notes, fares and each rider's flight (`lib/rideshare/crypto.ts`). `RIDESHARE_ENCRYPTION_KEY` is 64 hex characters, made with `openssl rand -hex 32`. Each Vercel environment gets a different key. Setting the Preview and Production keys, with a copy in the team's password manager, is still an open item in the Rideshare plan (`docs/modules/rideshare.md:252`).

Without the variable, a key is generated only for a local database on the teammate's own machine. It is stored in `.data/`, which git ignores. A shared or deployed database without the key gets an error the first time Rideshare encrypts or decrypts. Rideshare pages that read or write rides then show an error, and the rest of the site keeps working. A shared or deployed database never falls back to the local key.

**Rotate:** the Rideshare owner coordinates with Yerbatyr, who manages Vercel.

1. Move the current key into `RIDESHARE_ENCRYPTION_KEY_PREVIOUS`.
2. Set a new `RIDESHARE_ENCRYPTION_KEY`.
3. Redeploy the affected environment with both keys.
4. With both keys set and `DATABASE_URL` pointing at that environment's database, run `npm run rideshare:reencrypt`. Check that the key id it prints matches the one the deployed app logs.
5. Confirm that it reports 0 values left under the previous key.
6. Remove `RIDESHARE_ENCRYPTION_KEY_PREVIOUS` and redeploy.

The script refuses to run with a previous key and no current key. It also refuses a laptop's local key against a shared database, so real data can never be re-encrypted under a local key (`scripts/rideshare-reencrypt.ts`).

**If it leaks:** someone who also has a copy of that environment's database could decrypt its ride details and flights. **If it's lost** without a backup, that environment's encrypted ride details can't be recovered.

### Google sign-in client

Google is the only way to sign in on the live site, so production must have both values (`.env.example`). Previews never offer Google, because their addresses change and can't be registered with Google (`lib/auth/google.ts:41-63`). Each environment that uses Google has its own client in the Google Cloud project, and production's client is never used locally.

- **Rotate:** make a new client secret for the production client in the Google Cloud project, put it in Vercel Production, redeploy, then delete the old secret in Google Cloud.
- **If it leaks:** the holder could redeem Google sign-in codes as GSB OS. A leaked secret alone doesn't let anyone sign in as a student. Each sign-in also needs the one-time verifier, state and nonce kept in that student's browser cookie, and Google's signed answer must say the account belongs to stanford.edu (`lib/auth/google.ts`).
- **If it's missing in production:** nobody can sign in. The sign-in page says Google sign-in is unavailable (`app/auth/google/route.ts:13-15`).

### Marketplace photo store: `BLOB_READ_WRITE_TOKEN`

Without the token, photos stay in server memory, which is how local development works (`lib/marketplace/photos.ts`). The app also reads the store's id from the token to allow photos from that one store in the Content Security Policy (`lib/csp.ts:16-22`).

- **Rotate:** the repo has no written procedure. Yerbatyr, whose team owns the store, replaces the token in Vercel and redeploys.
- **If it leaks:** the holder could upload, list and delete files in the photo store. They could delete listing photos, or use up the free plan's 2,000 upload and list operations a month. Going over that blocks Blob, and every photo on the site stops loading (`docs/modules/marketplace.md:291-297`).

### Events tokens: `CRON_SECRET` and `EVENTS_SHARE_SECRET`

Both routes compare the token in constant time and answer 401 to anyone else. Without its variable, each route answers 503 and does nothing (`app/api/cron/import-events/route.ts`, `app/api/events/share/route.ts`).

- **Rotate:** make a new value with `openssl rand -hex 32`, replace it in Vercel and redeploy. Vercel Cron sends the new `CRON_SECRET` by itself. To turn the share route off, delete `EVENTS_SHARE_SECRET`.
- **If `CRON_SECRET` leaks:** anyone could start extra imports. Each run is capped (see `COST-CONTROLS.md`) and saves only what the daily run would. Extra runs would use Vercel function time and send more requests to Stanford's sites.
- **If `EVENTS_SHARE_SECRET` leaks:** anyone could save lists of up to 200 events at a time into the events every student sees (`lib/events/shared-events.ts:21-22`).

### Seeded test users: `SEED_USER_PASSWORD`

The test sign-in page is a 404 in production, and the server refuses it there too. Everywhere else it accepts only users the seed script created (`lib/auth/test-sign-in.ts`). The seed script refuses a password that zxcvbn, a password strength checker, scores below 3 out of 4 (`scripts/db-seed.ts:26`).

- **Rotate:** pick a new phrase and run `npm run db:seed` again against that database with `SEED_ALLOWED=1`. Setting a new password ends the test users' sessions (`lib/db/seed.ts:21-24`).
- **If it leaks:** someone could sign in to a preview deployment as the test student, group leader or admin. Previews hold only seeded data. Real students' data never reaches a preview (`docs/encryption-and-neon.md`, "Setting up Neon").

## Credentials outside the app

| Credential | What it's for | Where it lives | Who holds it |
|---|---|---|---|
| Claude account login | Runs the offline Academics summaries through Claude Code's command-line tool (`scripts/academics/claude_cli.py`) | The command-line tool's own sign-in on the laptop that runs the scripts. Never in the repo, Vercel or `.env.local`. | Bruno, on his personal Claude subscription. PR #152 records this as an accepted risk (see the Decision section of `AI-CONSENT.md`). |
| Vercel, Neon, Google Cloud and GitHub accounts | Each person's own login to the services that hold the secrets above | Each person's own account | Each account owner |

The Academics scripts never use an Anthropic API key. They remove `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` from the environment before every call (`scripts/academics/claude_cli.py:87-92`), so the tool uses the signed-in account.

- **Rotate:** each account owner signs out, changes the password and ends other sessions in that service's settings. For the Claude login, that's `claude auth logout` on the laptop, then signing in again.
- **If the Claude login leaks:** someone could use that subscription's usage. It gives no access to GSB OS data, the database or Vercel.

## Settings that aren't secrets

These are configuration. They hold no credential, so they may appear in docs and commands.

| Name | What it does |
|---|---|
| `APP_URL` | This site's own address for Google's redirect, when it isn't the local one or Vercel's production domain |
| `SEED_ALLOWED` | `npm run db:seed` refuses to run without `SEED_ALLOWED=1`. Never set in production. |
| `PRODUCTION_DATABASE_HOST` | Production database hostnames. The seed script refuses to run against them. |
| `MARKETPLACE_SEED_ALLOW_HOST`, `RIDESHARE_SEED_ALLOW_HOST` | Name a dev or preview database host that the sample data scripts may write to |
| `CLAUDE_BIN`, `SYLLABI_RAW` | Paths for the offline Academics scripts: the Claude command-line tool and the raw syllabus text |
| `VERCEL`, `VERCEL_ENV`, `VERCEL_PROJECT_PRODUCTION_URL`, `NODE_ENV`, `CI` | Set by Vercel, Node or GitHub Actions. The app reads them to tell production, preview, local development and CI apart. |

## If a secret is exposed

Rotate it the same day, using the steps above. If it reached a commit, reset the credential first, then rewrite the commits that contain it.
