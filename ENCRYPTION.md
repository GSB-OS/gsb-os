# Encryption

This file describes how GSB OS protects data in transit, at rest and inside
the application. It was checked line by line against `main` at commit
`7f7d740` on Dec 2, 2026. Key names appear here. Key values never do.

## At a glance

| What | How | Key (environment variable) | Code |
|---|---|---|---|
| Students' names and Stanford emails | AES-256-GCM under a random data key per student, which is itself encrypted with a master key | `ENCRYPTION_MASTER_KEY` (and `ENCRYPTION_MASTER_KEY_PREVIOUS` during a rotation) | `lib/crypto/`, `lib/db/users.ts` |
| Email lookup at sign-in | HMAC-SHA256 of the canonical email | `EMAIL_INDEX_KEY` | `lib/crypto/index.ts` (`emailIndex`) |
| IP addresses and emails in the sign-in attempt limits | HMAC-SHA256 with a fixed prefix | `EMAIL_INDEX_KEY` | `lib/auth/rate-limit.ts` (`limitKey`) |
| Rideshare places, notes, fares and flights | AES-256-GCM under a key per student derived with HKDF-SHA256, bound to the field, the owner and the ride | `RIDESHARE_ENCRYPTION_KEY` (and `RIDESHARE_ENCRYPTION_KEY_PREVIOUS` during a rotation) | `lib/rideshare/crypto.ts` |
| Session tokens | Only the SHA-256 of a 32-byte random token is stored | None | `lib/auth/session.ts` |
| Test users' passwords (local development and previews only) | argon2id | None | `lib/auth/password.ts` |
| Browser to the site | HTTPS from Vercel | Managed by Vercel | Vercel |
| App to the database | TLS, required by the app for any database that isn't on the same machine | Managed by Neon | `lib/db/db.ts` (`assertTlsUrl`) |
| Database storage | Encrypted at rest by Neon | Managed by Neon | Neon |

Everything else in the database is stored as plain text. The last sections
list it and explain why.

## In transit

**Browser to Vercel.** Vercel serves the site over HTTPS. When a page is
loaded over HTTPS, the Content-Security-Policy adds
`upgrade-insecure-requests` (`lib/csp.ts`). The session cookie is `Secure` in
production (`lib/auth/actions.ts`, `app/auth/callback/route.ts`). The app
doesn't set a `Strict-Transport-Security` header itself (`next.config.mjs`).

**App to Neon.** `assertTlsUrl()` in `lib/db/db.ts` refuses any
`DATABASE_URL` whose `sslmode` isn't `require`, `verify-ca` or `verify-full`.
Only `localhost`, `127.0.0.1` and `::1` are exempt. Every pool the app opens
goes through this check, so a connection string copied without its `sslmode`
fails at startup with a message that says how to fix it. Neon's own
connection strings already include `sslmode=require`.

**App to Google.** Sign-in talks to `https://accounts.google.com`,
`https://oauth2.googleapis.com` and `https://www.googleapis.com` over HTTPS,
with a 10-second timeout, and refuses redirects (`lib/auth/google.ts`).

**App to Vercel Blob.** Listing photos are uploaded through the
`@vercel/blob` SDK over HTTPS and served from
`https://<store id>.public.blob.vercel-storage.com`
(`lib/marketplace/blob-photos.ts`).

## At rest

**Neon.** Neon encrypts the storage behind every Postgres database it hosts.
The team doesn't hold or manage those keys. This protects against someone who
gets the disks. It does nothing against someone who can log in to the
database, which is why the fields below are also encrypted by the app.
Neon's point-in-time history keeps the same ciphertext as the live tables.

**Vercel Blob.** Listing photos are stored by Vercel. The app doesn't encrypt
them. They're public objects with a random UUID in the name, so anyone who has
a photo's URL can open it without signing in.

## Students' names and emails (foundation, PR #73)

**What's protected.** `users.email_enc` and `users.name_enc`. These are the
only copies of a student's email and name. Google sign-in (PR #128) stores
nothing else from Google: no tokens, no Google account id and no profile
picture.

**Algorithm.** Each student gets a random 256-bit data key when their account
is created (`newUserKey` in `lib/crypto/index.ts`). Each field is encrypted
with AES-256-GCM under that data key, with a fresh random 12-byte IV and a
16-byte authentication tag (`lib/crypto/cipher.ts`). A stored value is text
in the form `v1.<iv>.<ciphertext and tag>`, base64url.

The data key is stored in `users.data_key`, encrypted with the master key,
also with AES-256-GCM. That column holds `<master key id>.v1.<iv>.<...>`. The
key id is the first 8 hex characters of the SHA-256 of the master key, so
the app can tell which master key wrapped a data key without storing the key
itself.

**Associated data.** GCM's associated data ties every value to where it
belongs, so a value copied into another column or another student's row
fails to decrypt:

- a field: `gsb-os|user:<user id>|users.email` or `gsb-os|user:<user id>|users.name`
- a data key: `gsb-os|users.data_key|user:<user id>`

**Email lookups.** The app can't search encrypted emails, so `users.email_hash`
holds HMAC-SHA256 of the canonical email, keyed with `EMAIL_INDEX_KEY`. It has
a unique index, which also keeps one account per address
(`db/migrations/foundation/002_encrypt_user_fields.sql`). `@gsb.stanford.edu`
addresses are hashed as `@stanford.edu`, and lookups also try the form the
student typed for accounts created before that rule (`lib/db/users.ts`,
`lib/auth/email.ts`).

**Attempt limits.** `auth_limits.key_hash` holds HMAC-SHA256 of
`auth_limits|<IP address or email>`, keyed with `EMAIL_INDEX_KEY`. The prefix
keeps these hashes different from `users.email_hash`, so the two tables
can't be joined. Rows are deleted soon after their window ends. Since sign-up
was removed in PR #128, only the test sign-in uses these limits.

**Keys.** `ENCRYPTION_MASTER_KEY` and `EMAIL_INDEX_KEY` are 32 random bytes in
base64, read from environment variables (`lib/crypto/keys.ts`). They're never
in the code or the database. `npm run keys:generate -- production` (or
`preview`) writes a new pair to a gitignored file without printing them. The
script's instructions say to add them to that Vercel environment only, mark
them Sensitive, keep a copy in the team's password manager and delete the
file. Local development and tests use fixed, public dev keys that need no
setup. Those are refused whenever `VERCEL` is set or `NODE_ENV` is
`production`, so real data is never encrypted with them. Setting only one of
the two keys is also refused.

**Rotation.** To rotate the master key, move the current value to
`ENCRYPTION_MASTER_KEY_PREVIOUS` (it accepts several, comma-separated), set a
new `ENCRYPTION_MASTER_KEY` and run `npm run db:migrate`. After the SQL
migrations, it re-encrypts every data key still wrapped under an older master
key (`encryptExistingUsers` in `lib/db/users.ts`). The Vercel build runs the
same script (`vercel-build` in `package.json`), so a deploy also does it. The
fields themselves don't need re-encrypting, because their data keys stay the
same. There's no rotation for `EMAIL_INDEX_KEY`. Changing it would need every
`email_hash` recomputed from the decrypted emails, and no script does that.

**Deleting an account.** Deleting the `users` row deletes the student's data
key with it, so anything still encrypted under that key can never be read
again (`lib/auth/delete-account.ts`).

## Rideshare (PRs #87 and #120)

**What's protected.** Everything a student types into Rideshare:

- `trips.destination_enc`, `trips.origin_area_enc`, `trips.notes_enc` and
  `trips.fare_enc`, under the organizer's key
- `trip_members.flight_enc`, under the rider's own key

**Algorithm.** AES-256-GCM with a fresh random 12-byte IV per value and the
16-byte tag checked on every read (`lib/rideshare/crypto.ts`). Each student's
key is derived from the master key with HKDF-SHA256, salt
`gsb-os/rideshare/v1`, info `user:<user id>`, 32 bytes. No per-student key is
stored anywhere. Rideshare has its own master key and doesn't use the
foundation's data keys.

**Stored format.** `rs2.<key id>.<base64url of IV, tag and ciphertext>`. The
key id is the first 8 hex characters of the SHA-256 of the master key.
Values written before PR #120 start with `rs1.` and have the same layout.

**Associated data.** Each value is bound to its field, its owner and its ride:

- `rs2|<field>|user:<owner id>|trip:<ride id>` for new values
- `rs1|<field>|user:<owner id>` for legacy values, which have no ride id

A value moved into another column, another student's row or another of the
same student's rides fails authentication and is never shown in the wrong
place (security audit RS-08, issue #85). A flight is bound to its
`trip_members` row, which is the rider and the ride. Because the ride id is
part of the associated data, posting a ride first reserves the id from the
`trips` identity sequence, then inserts the row with ciphertexts bound to it,
in one transaction (`createRide` in `lib/rideshare/store.ts`). A row that
fails to decrypt is logged by id and left out of the page, so one bad row
can't break the feed (RS-05).

**Keys.** `RIDESHARE_ENCRYPTION_KEY` is 64 hex characters (32 bytes), made
with `openssl rand -hex 32`, one per environment, never in git. Without it:

- in production, every Rideshare read or write fails with an error that names
  the variable
- with `RIDESHARE_ENCRYPTION_KEY_PREVIOUS` set and no current key, it fails
  (RS-01)
- against a database that isn't on this machine, it fails
- only for a local database (PGlite in `.data/`, or a `DATABASE_URL` on
  `localhost`) does it create a random dev key in `.data/` (gitignored,
  file mode 0600) and log that it did

When the key is missing, the Rideshare pages show a friendly error and the
rest of the site keeps working.

**Rotation and the RS-08 format upgrade.** `npm run rideshare:reencrypt`
(`scripts/rideshare-reencrypt.ts`) rewrites every value that's under an older
master key or still in the `rs1.` format. For a rotation, set
`RIDESHARE_ENCRYPTION_KEY_PREVIOUS` to the old key and
`RIDESHARE_ENCRYPTION_KEY` to a new one, run the script against that
environment's `DATABASE_URL`, check that it reports 0 left and that the key
id it prints matches the deployed one, then remove the previous key. For the
format upgrade alone, only the current key is needed. The script refuses to
run on a laptop's dev key against a shared database. Each update applies only
if the stored value hasn't changed since it was read, so a concurrent save
is never overwritten (RS-07).

**Still to do after PR #120.** The team has to run
`npm run rideshare:reencrypt` once against preview and once against
production, each with that environment's key and database URL, and check
that it reports 0 left. Older app code can't read `rs2.` values, so it must
run after the deploy. Whether it has run can't be seen from the repository.
Until it does, rides posted before PR #120 still read correctly but stay
swappable between one owner's own rides.

**Deleting an account.** Rideshare keys are derived from the master key, so
they can't be deleted per student. Account deletion removes the student's
rides, seats, flights and join history instead (`deleteRideshareDataForUser`,
called by `deleteAccount`), and every Rideshare table cascades from `users`.

## Hashes, tokens and signatures

These aren't encryption, but they protect secrets in the same way: a copy of
the database can't be turned back into something usable.

- **Session tokens.** A session token is 32 random bytes. The cookie
  `gsb_session` carries the token, and `sessions.token_hash` stores only its
  SHA-256, so a database copy can't be used to sign in. The cookie is
  `httpOnly`, `SameSite=Lax`, `Secure` in production and lasts at most 14
  days. A session also ends after 7 days unused (`lib/auth/session.ts`).
- **Google sign-in.** The flow uses PKCE (S256), `state` and `nonce`, each 32
  random bytes. They travel in the `gsb_oauth` cookie, which is base64url
  JSON. It isn't encrypted or signed, because it only holds values for the
  visitor's own sign-in. The cookie is `httpOnly`, `SameSite=Lax`, `Secure`
  over HTTPS, limited to `/auth` and valid for 10 minutes. `state` and
  `nonce` are compared in constant time. The ID token's RS256 signature is
  checked against Google's published keys, with the algorithm fixed in code.
  Its issuer, audience, expiry, nonce, `hd` claim (`stanford.edu`) and
  `email_verified` are checked too. Tokens from Google are never stored
  (`lib/auth/google.ts`).
- **Passwords.** Students sign in with Google only (PR #128).
  `users.password_hash` remains for the seeded test users, who sign in on
  `/sign-in/test` in local development and on previews. That page and its
  action refuse everyone in production (`lib/auth/test-sign-in.ts`). Hashes
  are argon2id with 19 MiB, 2 passes, parallelism 1 and a 16-byte salt,
  compared in constant time (`lib/auth/password.ts`). In production,
  sessions of any account that still has a password are ignored, and the
  first Google sign-in to such an account deletes its password
  (`lib/auth/session.ts`, `lib/auth/google-account.ts`). Accounts from
  before PR #128 whose owner hasn't signed in with Google since still hold an
  argon2id hash.
- **Bearer secrets.** `CRON_SECRET` (the daily events import) and
  `EVENTS_SHARE_SECRET` (`POST /api/events/share`) are compared with
  `timingSafeEqual` (`app/api/cron/import-events/route.ts`,
  `app/api/events/share/route.ts`).
- **Ids that aren't secrets.** Shared events get an id from a truncated
  SHA-256 of the invite's UID or title and the start time, only to skip
  duplicates (`lib/events/share-event.ts`). Key ids are truncated SHA-256
  hashes of the keys, safe to print.

## What isn't encrypted, and why

Encrypted columns can't be filtered, sorted, joined or checked by a
constraint in SQL. So the app encrypts the personal fields a database reader
could misuse, and leaves in plain text what the queries need and what every
signed-in student is meant to see anyway. The project's hard rules keep the
riskiest data out of the database entirely: no grades, GPA, transcripts, bid
results, financial data, home addresses or phone numbers.

- **Accounts.** `users.id`, `role`, `seeded`, `created_at` and the hashes
  described above. The old `users.email` and `users.name` columns still
  exist, but a check constraint requires them to be empty on every encrypted
  row (`users_encrypted_check`). A later migration is meant to drop them.
  `sessions`, `groups` and `group_leaders` hold ids, club names and times.
- **Announcements.** Titles and bodies, which are posted for followers to
  read.
- **Events.** Every event field, including those of events students share
  from MBA blasts, CareerHub or elsewhere, plus sign-ups, saved events and
  the sign-up and leave log (`event_action_log`). Events are meant for every
  signed-in student, and the list and calendar filter and sort on these
  columns.
- **Marketplace.** Listing titles, descriptions, prices, categories, status,
  photo URLs in `listing_photos`, and each listing's past prices in
  `listing_price_changes` (#157), which holds only prices and dates. The
  photo upload log, `listing_photo_uploads` (#162), holds the uploader's id,
  the photo's URL, when it was uploaded and removed, and whether it had a
  thumbnail. It's deleted with the account. Listings are for every signed-in
  student to read. The photos themselves are in Vercel Blob, as described
  above.
- **Academics.** Course, section and professor data, official evaluation
  results and the AI summaries, which come from Stanford sources and are the
  same for every student. Student reviews (rating, text, term, professor)
  and bidding tips are plain text with the author's `user_id`. The id is
  needed for one review per student per course and for editing or deleting.
  The pages never return the author (`lib/academics/reviews.ts`).
- **Rideshare.** Departure time, flexibility, group size, status, airport,
  direction, destination category (`destination_key`), transport, organizer
  id, join times and the join and leave history. Browse and the limits filter
  and count on these. `destination_key` is one of a fixed list (`sfo`,
  `sjc`, `oak`, `sf`, `tahoe`, `other`). The destination the student typed is
  only stored encrypted.
- **Logs.** Vercel's function logs. The app logs ids, error codes and
  messages. A few actions still log whole error objects (security audit
  SA-26). A `users` row in such a log holds only ciphertext and hashes.

## If a key is lost or leaks

- **`ENCRYPTION_MASTER_KEY` lost.** No data key in that environment can be
  unwrapped, so every name and email there is unreadable for good. A backup
  copy outside Vercel is the only recovery.
- **`EMAIL_INDEX_KEY` lost.** Names and emails still decrypt, but sign-in
  can't find any existing account by email.
- **`RIDESHARE_ENCRYPTION_KEY` lost.** Every ride's places, notes, fares and
  flights in that environment are unreadable for good.
- **A key leaks.** A leaked key matters only together with a copy of the
  database. Rotate the master keys as described above. Rotation re-encrypts
  the wrapped data keys and every Rideshare value. It can't protect data an
  attacker already copied. The foundation's per-student data keys themselves
  stay the same through a rotation, so anyone who unwrapped them from an old
  copy can still read those students' fields.
