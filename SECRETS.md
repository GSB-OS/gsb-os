# Secrets

We store secrets in environment variables. These include DATABASE_URL, SEED_USER_PASSWORD, ENCRYPTION_MASTER_KEY, and EMAIL_INDEX_KEY. CRON_SECRET and BLOB_READ_WRITE_TOKEN support Events and Marketplace, while RIDESHARE_ENCRYPTION_KEY is being added with #87. RESEND_API_KEY sends the sign-up verification emails (#42); MAIL_FROM and APP_URL go with it but aren't secret.

Locally, secrets are stored in .env.local, which Git ignores. Development, preview, and production have separate Neon credentials and Vercel environment variables.

We use Gitleaks to prevent secrets from being committed. Developers must install the Git hooks in each clone or worktree.

We keep recovery credentials in a private password manager, accessible only to authorized team members.

If a secret is exposed, we rotate it immediately:
- Database: Yerbatyr resets the Neon password, updates Vercel, and redeploys.
- Seed passwords: Yerbatyr updates the passwords and seeded accounts.
- Cron and Blob: The respective module owners regenerate the tokens in Vercel.
- Encryption keys: Yerbatyr generates new keys and re-encrypts affected data before retiring the old keys.
- Claude and GitHub: Each account owner revokes and renews their credentials.

Our goal is to complete urgent rotations the same day.

Rideshare uses `RIDESHARE_ENCRYPTION_KEY` to encrypt sensitive ride information. `RIDESHARE_ENCRYPTION_KEY_PREVIOUS` is a temporary variable used only during key rotation to keep existing encrypted data readable.

Separate encryption keys are planned for Vercel Preview and Production. These keys have not yet been configured. During local development, the application generates a key automatically only when no key has been configured and the database is local. The generated key is stored in `.data/`, which is ignored by Git and is not committed or shared. If a non-local database is used without an encryption key, the application displays an error instead of generating a development key.

Backups of the Preview and Production encryption keys are planned for the team's password manager but have not yet been created. If an encryption key is permanently lost without a backup, the affected environment's encrypted ride information cannot be recovered. Rides may disappear from lists that require successful decryption, and individual ride pages may display errors.

In a deployed environment, a missing key causes Rideshare pages that read or write encrypted information to display errors. The rest of the application continues to function. Deployed environments do not fall back to the local development key.

If the Rideshare encryption key is exposed, the Rideshare owner coordinates with Yerbatyr, who manages Vercel, to rotate it. The intended procedure is:

1. Move the existing key into `RIDESHARE_ENCRYPTION_KEY_PREVIOUS`.
2. Generate and configure a new `RIDESHARE_ENCRYPTION_KEY`.
3. Redeploy the affected environment with both keys.
4. Verify that both encryption keys are configured in the environment running the command and that `DATABASE_URL` points to the affected environment's database. Run `npm run rideshare:reencrypt`.
5. Confirm that the script reports 0 remaining values encrypted with the previous key.
6. Remove `RIDESHARE_ENCRYPTION_KEY_PREVIOUS` after successful re-encryption and redeploy as needed.
