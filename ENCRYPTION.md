# Encryption

Passwords are hashed with Argon2id, session tokens are stored as SHA-256 hashes, and connections use HTTPS/TLS. Neon also encrypts data at rest.

Most user information, including emails, names, event details, and sign-ups, remains stored as plain text. Rideshare is an exception, as it already uses application-level encryption for selected sensitive fields described below.

We plan to extend application-level encryption to additional stored user information, including Marketplace listings and reviews, using AES-256-GCM. Rideshare already implements AES-256-GCM encryption for its sensitive ride details.

For the planned shared encryption foundation, we would use separate encryption keys per user, protected by a master key stored in Vercel environment variables. Each environment would have its own master key. This limits how much information a single compromised user key can expose. Rideshare separately derives per-student keys from its own master key, `RIDESHARE_ENCRYPTION_KEY`. Separate Preview and Production values are planned but have not yet been configured in Vercel.

For encrypted emails, we would use an HMAC column to support login and lookups.

The public course catalog can remain unencrypted. Yerbatyr will own the planned shared encryption foundation, while each module handles its own user data. Rideshare already implements its encryption within the Rideshare module.

Rideshare uses application-level encryption to protect sensitive ride information. Its master encryption key is `RIDESHARE_ENCRYPTION_KEY`. Separate keys are planned for Preview and Production, but they have not yet been configured in Vercel.

Rideshare encrypts destinations, leaving-from locations, notes, fares, and individual riders' flight information. Encryption uses AES-256-GCM with a fresh random nonce for each value. The nonce ensures that encrypting identical information multiple times produces different ciphertext. GCM's authentication tag detects tampering and is verified during decryption.

Each student has an individual encryption key derived from the master key using HKDF-SHA256. Ride details use the organizer's derived key, while each rider's flight information uses that rider's own derived key. This avoids storing a separate encryption key for every student.

Encrypted values are authenticated using their field and owner information. Moving a value into another field or another student's record causes authentication to fail rather than returning incorrect information.

Times, group size, status, airport, direction, destination category, transport, and flexibility minutes remain unencrypted because they support filtering, sorting, and other application operations.

The memberships table contains both plaintext and encrypted information. Membership identifiers and join timestamps remain plaintext, while each rider's flight information is encrypted. The organizer's ID on each ride also remains plaintext.

The join/leave history table remains unencrypted and stores ride identifiers, student identifiers, join/leave actions, and timestamps. Rider names and email addresses are read from the users table, where they remain plaintext.

A known limitation, RS-08 (issue #85), is that encrypted values are bound to their field and owner but not to a specific ride. This limitation is tracked for future correction.

If the master encryption key is permanently lost without a backup, the affected environment's encrypted ride information cannot be recovered. Secure backups are therefore necessary for recovery.
