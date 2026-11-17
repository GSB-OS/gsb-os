# Secrets

We store secrets in environment variables. These include DATABASE_URL, SEED_USER_PASSWORD, ENCRYPTION_MASTER_KEY, and EMAIL_INDEX_KEY. CRON_SECRET and BLOB_READ_WRITE_TOKEN support Events and Marketplace, while RIDESHARE_ENCRYPTION_KEY is being added with #87.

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
