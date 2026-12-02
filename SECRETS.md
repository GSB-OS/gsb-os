# SECRETS.md

## Where we store secrets

- Vercel environment variables for production and preview.
- .env.local for local development.
- Team password manager for backup encryption keys.
- Different encryption keys for production and preview.

## Secrets and ownership

| Secret | Purpose | Owner |
|---|---|---|
| DATABASE_URL and DATABASE_URL_UNPOOLED | Database access | Yerbatyr / individual developers |
| ENCRYPTION_MASTER_KEY | Protect student encryption keys | Yerbatyr |
| EMAIL_INDEX_KEY | Email lookup | Yerbatyr |
| RIDESHARE_ENCRYPTION_KEY | Encrypt ride information | Wakaba and Yerbatyr |
| GOOGLE_CLIENT_SECRET | Google login | Yerbatyr |
| BLOB_READ_WRITE_TOKEN | Marketplace photos | Yerbatyr |
| CRON_SECRET | Automatic events import | Yerbatyr |
| EVENTS_SHARE_SECRET | Events sharing endpoint | Yerbatyr |
| SEED_USER_PASSWORD | Test accounts | Each developer |

## Keeping secrets out of Git

- .env.example contains variable names and empty values.
- Other .env files are gitignored.
- Gitleaks checks commits and pushes.
- GitHub Actions scans the full Git history.
- Local development uses PGlite and public development keys.
- Development keys are blocked in production.
- Key generation command: npm run keys:generate -- production.

## Key rotation and leaks

- Master key rotation: ENCRYPTION_MASTER_KEY_PREVIOUS and redeploy.
- Rideshare rotation: RIDESHARE_ENCRYPTION_KEY_PREVIOUS and npm run rideshare:reencrypt.
- Leaked encryption key: attacker would also need access to the encrypted data.
- Lost master key: student names and emails cannot be recovered.
- Email index key rotation is currently unsupported.

## External credentials and open questions

- Each team member uses their own personal Claude Code subscription.
- No Anthropic API key.
- Confirm Google Cloud project ownership.
- Confirm Neon plan and Events sharing secret.
- Confirm Rideshare keys in production and preview.
