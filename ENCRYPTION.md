# ENCRYPTION.md

## Data in transit

- HTTPS provided by Vercel.
- Database connections must use TLS.
- Connection strings without an accepted sslmode are rejected.

## Data at rest

- Neon encrypts database storage.
- Neon manages its own storage encryption keys.
- Marketplace photos have public URLs with random UUIDs.
- Photos have no application-level encryption.

## Student information

- Names and emails encrypted using AES-256-GCM.
- Each student has a random 256-bit encryption key.
- Student keys are protected by ENCRYPTION_MASTER_KEY.
- Encrypted values are linked to the student and database column.
- Copying an encrypted value to another user or column causes decryption to fail.

## Rideshare

- Encrypted fields:
  - Destination.
  - Origin area.
  - Notes.
  - Fare.
  - Flight information.
- AES-256-GCM encryption.
- Student keys derived using HKDF-SHA256.
- Encrypted values linked to the field, owner and ride.

## Hashing

- Email lookup: HMAC-SHA256.
- Session tokens: SHA-256.
- Test account passwords: Argon2id.

### Google sign-in

- Google OAuth is used for sign-in on the live website.
- One-time state and nonce values are used to protect the login process.
- These values are stored in a short-lived cookie.
- State protects against CSRF attacks, while nonce helps prevent replay attacks.

## Plain text data

- Announcements and events.
- Marketplace listings.
- Course reviews and bidding tips.
- Ride times, airports and destination keys.
- Marketplace photo upload records.
- Plain text allows database filtering, sorting and joins.
- Grades, GPA, addresses and phone numbers are excluded from the platform.

## Account deletion and limitations

- Deleting a student also deletes their personal encryption key.
- Rideshare records and photo upload records are deleted.
- Losing the master key means losing access to encrypted student information.
- Email index key rotation remains unsupported.
- Rideshare re-encryption deployment status needs confirmation.
- The application does not set its own HSTS header.
