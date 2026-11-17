# Encryption

Passwords are hashed with Argon2id, session tokens are stored as SHA-256 hashes, and connections use HTTPS/TLS. Neon also encrypts data at rest.

We currently do not have application-level encryption. User information, including emails, names, event details, and sign-ups, is stored as plain text.

We plan to encrypt all stored user information, including Marketplace listings, rideshare details, and reviews, using AES-256-GCM.

We would use separate encryption keys per user, protected by a master key stored in Vercel environment variables. Each environment would have its own master key. This limits how much information a single compromised key can expose.

For encrypted emails, we would use an HMAC column to support login and lookups.

The public course catalog can remain unencrypted. Yerbatyr will own the encryption foundation, while each module will handle its own user data.
