# Secrets

We store secrets in environment variables. Currently, we use DATABASE_URL and SEED_USER_PASSWORD. CRON_SECRET and BLOB_READ_WRITE_TOKEN are being added.

Locally, secrets are stored in .env.local, which Git ignores. Vercel manages deployment secrets. We require separate credentials for development, preview, and production, although this separation still needs to be verified.

We use Gitleaks to detect accidentally committed secrets. However, developers must install the Git hooks in each clone or worktree.

We plan to keep backup credentials in a private password manager.

If a secret is exposed, we will rotate it immediately:
- DATABASE_URL: Yerbatyr resets the Neon password, updates Vercel, and redeploys.
- SEED_USER_PASSWORD: Yerbatyr changes the password and updates the seeded users.
- CRON_SECRET: The Events owner generates a new token and updates Vercel.
- BLOB_READ_WRITE_TOKEN: The Marketplace owner regenerates the token and updates Vercel.
- Claude and GitHub credentials: Each account owner revokes or renews their own credentials.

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
