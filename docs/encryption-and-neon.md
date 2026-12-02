# Encryption and the Neon database (foundation)

Technical reference for the foundation's encryption (issue #52, SA-12) and for
setting up Neon. `ENCRYPTION.md` at the root is the team's hand-written
Checkpoint 2 summary; this file is the detail behind it.

## How student data is encrypted

- **One key per student.** Signing up creates a random 256-bit data key for
  that student. It's stored in their `users` row (`data_key`), encrypted with
  the environment's master key, so a copy of the database can't read it.
- **Field by field.** Each sensitive field is encrypted on its own with
  AES-256-GCM and the owner's data key. Every value is bound to its owner's id
  and its field name, so it can't be copied onto another student or column.
- **Email lookups.** `users.email_hash` is an HMAC-SHA256 of the normalized
  email, with its own key. Sign-in and "one account per email" use it; the
  email itself is only in `email_enc`. New accounts hash the canonical form
  (`@gsb.stanford.edu` written as `@stanford.edu`, see `lib/auth/email.ts`),
  and lookups also try the `@gsb.stanford.edu` form for older accounts.
- **Deleting an account destroys its key.** Anything a module encrypted for
  that student can never be read again, even from a backup. Modules still
  delete their rows (hard rule 5).
- **Connections use TLS.** The app refuses a non-local `DATABASE_URL` without
  `sslmode=require` (or `verify-full`). Neon's strings already have it.

What's encrypted today: `users.email` and `users.name`. Passwords stay
argon2id hashes and session tokens SHA-256 hashes (hashes, not encryption, so
they can't be reversed at all). The public course catalog isn't encrypted.

### Keys

| Variable | What it is |
|---|---|
| `ENCRYPTION_MASTER_KEY` | 32 random bytes, base64. Encrypts each student's data key. |
| `EMAIL_INDEX_KEY` | 32 random bytes, base64. Key for the email lookup hash and for the hashed IPs and emails in `auth_limits`. |
| `ENCRYPTION_MASTER_KEY_PREVIOUS` | Only during rotation: old master key(s), comma-separated. |

- **Production and preview** each have their own keys, set in Vercel's
  environment variables and marked Sensitive. Make them with
  `npm run keys:generate -- production` (or `preview`): it writes
  `.data/keys-<env>.env` and never prints them.
- **Keep a copy of the production keys in the team's password manager.**
  Losing the master key means losing every student's email and name.
- **Local development and tests need no keys**: they use fixed dev keys that
  are public and only ever protect made-up seed data. The app refuses to start
  without real keys on Vercel or with `NODE_ENV=production`.

**Rotating the master key:** set the new key as `ENCRYPTION_MASTER_KEY`, put
the old one in `ENCRYPTION_MASTER_KEY_PREVIOUS`, deploy (the build runs
`db:migrate`, which re-encrypts every data key under the new master key), then
remove the old key. Students' data itself isn't re-encrypted; only their data
keys are.

### For module owners: encrypting your own data

```ts
import { getUserCipher } from '../crypto/index.ts';

const cipher = await getUserCipher(db, user.id);
const stored = cipher.encrypt('rides.notes', notes);   // save this text
const notes = cipher.decrypt('rides.notes', row.notes); // when reading
```

- Name the field `<table>.<column>`, and use the same name to decrypt.
- For many students at once (a listings grid), use `getUserCiphers(db, ids)`:
  one query.
- Encrypted columns can't be searched, sorted, filtered or compared in SQL.
  Encrypt text that's only displayed (descriptions, notes), not columns you
  query on (dates, prices, status, category).
- Don't copy anyone's name or email into your tables. Store the user id and
  look them up when rendering: `getUserNames(db, ids)` and, for contact
  links only, `getContactEmails(db, ids)` (`lib/db/directory.ts`).

## Setting up Neon

Three Neon projects, each with its own keys:

| Environment | Neon project | Keys |
|---|---|---|
| Production | `gsb-os-prod` | production keys, in Vercel |
| Preview (every PR) | `gsb-os-preview`: a branch per deployment, copied from its seeded `main` | preview keys, in Vercel |
| Each teammate's laptop | `gsb-os-dev`: one branch per teammate (or no Neon at all: PGlite in `.data/`) | the fixed dev keys (none to set) |

Data is encrypted with the keys of whoever wrote it, so a database only works
with the keys it was seeded with. That's why preview gets seeded with the
preview keys, and teammates get their own project instead of branches of
preview. It also means real students' data never reaches a preview.

1. **Pick the region.** Vercel → Settings → Functions shows the function
   region (`iad1`, Washington DC, by default). Create the Neon projects in the
   closest one (AWS US East 1 for `iad1`).
2. **Create the projects** in the Neon console: `gsb-os-prod`,
   `gsb-os-preview` and `gsb-os-dev`. Default Postgres version, one database
   each.
3. **Production.** In `gsb-os-prod`, Connect → copy the connection string
   (pooled). In Vercel → Settings → Environment Variables, add
   `DATABASE_URL` with that value, for **Production only**, marked
   Sensitive. Optionally add the direct (unpooled) string as
   `DATABASE_URL_UNPOOLED`; migrations use it when it's there.
4. **Preview.** Connect `gsb-os-preview` to the Vercel project with Neon's
   Vercel integration, for **Preview only**, with a database branch created for
   each preview deployment. It adds `DATABASE_URL` (and the unpooled one) to
   Preview by itself.
5. **Keys.** Run `npm run keys:generate -- production` and
   `npm run keys:generate -- preview`. In Vercel → Settings → Environment
   Variables, paste each file's contents into its own environment only, mark
   them Sensitive, and save both sets in the team's password manager, labeled
   by environment. Vercel never shows a Sensitive value again, so a set that
   isn't saved is lost. Keep the preview file for step 6.
6. **Seed preview with the preview keys.** Make a temporary file
   `.env.preview-seed` with these lines: `DATABASE_URL=` (the
   `gsb-os-preview` main branch's string), the two lines from
   `.data/keys-preview.env`, `SEED_USER_PASSWORD=` and `SEED_ALLOWED=1`. Run
   `node --env-file=.env.preview-seed scripts/db-seed.ts`, then delete both
   `.env.preview-seed` and `.data/keys-preview.env`, once the preview keys
   are in the password manager. Every preview branch copies this seed.

   Seeding preview again later (for example `scripts/marketplace-seed.ts`
   for demo listings) needs the same file with the same preview keys. Run
   without them, a seed falls back to the public dev keys and writes test
   users the preview site can't read, so their sign-in fails. If the preview
   keys are ever lost, generate new ones, replace them in Vercel's Preview
   environment, delete the old test users and their events from the preview
   database, seed again, and redeploy the open previews.
7. **Deploy.** Push or redeploy. `vercel-build` runs `db:migrate` before
   `next build`, and the build log shows "Applied: ..." the first time. If
   `DATABASE_URL` or the keys are missing, the build fails and says which.
8. **Teammates' dev databases (optional).** Each person creates a branch of
   `gsb-os-dev` (Branches → New branch, from `main`), copies its connection
   string into their own `.env.local` as `DATABASE_URL`, adds
   `SEED_ALLOWED=1`, and runs `npm run db:seed`. No keys go in
   `.env.local`. Never paste a connection string in chat or commit it.
