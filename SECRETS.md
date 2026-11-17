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
