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
  email itself is only in `email_enc`.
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
| `EMAIL_INDEX_KEY` | 32 random bytes, base64. Key for the email lookup hash. |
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

## Setting up Neon (Vercel integration)

Two Neon databases, both connected through Vercel, plus your own dev branch:

| Environment | Database | Keys |
|---|---|---|
| Production | `gsb-os-prod` | production keys |
| Preview (every PR) | a branch of `gsb-os-preview`, made per deployment | preview keys |
| Your laptop | PGlite in `.data/`, or your own branch of `gsb-os-preview` | dev keys (none to set) |

Preview has its own database, not branches of production, so real students'
data never ends up in a preview, and preview keys could never decrypt it.

1. **Production database.** Vercel → the gsb-os project → Storage → Create
   Database → Neon. Name it `gsb-os-prod` and connect it to **Production**
   only. Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to that
   environment.
2. **Preview database.** Create a second Neon database, `gsb-os-preview`,
   connected to **Preview** only, with database branches for preview
   deployments turned on. Each PR's preview then gets its own copy.
3. **Keys.** Run `npm run keys:generate -- production` and
   `npm run keys:generate -- preview`. In Settings → Environment Variables,
   import each file into its own environment only, mark the variables
   Sensitive, save the production ones in the password manager, then delete
   both files.
4. **Deploy.** The `vercel-build` script runs `db:migrate` before
   `next build`, so each deployment's database is migrated (and its users
   encrypted) automatically. If keys or `DATABASE_URL` are missing, the build
   fails with a message saying which.
5. **Seed the preview database once** so previews have test users and events:
   copy `gsb-os-preview`'s connection string from Neon into your `.env.local`
   for a moment, run `npm run db:seed`, then put your own dev URL back. New
   preview branches copy that seed data.
6. **Teammates' dev databases.** In Neon, each person creates their own
   branch of `gsb-os-preview` and puts its connection string in their
   `.env.local` as `DATABASE_URL`. Never paste it in chat or commit it.
