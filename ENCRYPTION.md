# Encryption

We hash passwords using Argon2id and store only SHA-256 hashes of session tokens. All database connections require TLS, and Neon encrypts data at rest.

We now have application-level encryption (#73). Each student has a separate data key protected by a master key. Names and emails are encrypted field by field, and emails are looked up using a keyed hash.

This limits how much information is exposed if an individual user's key is compromised.

Rideshare data will also be encrypted (#87). Events, Marketplace listings, and reviews are still stored in plain text, so extending encryption to these modules remains a priority.

Encryption keys are stored separately from the database in environment variables. Yerbatyr owns the encryption foundation, while each module is responsible for protecting its own user data.

Rideshare uses application-level encryption to protect sensitive ride information. Its master encryption key is `RIDESHARE_ENCRYPTION_KEY`. Separate keys are planned for Preview and Production, but they have not yet been configured in Vercel.

Rideshare encrypts destinations, leaving-from locations, notes, fares, and individual riders' flight information. Encryption uses AES-256-GCM with a fresh random nonce for each value. The nonce ensures that encrypting identical information multiple times produces different ciphertext. GCM's authentication tag detects tampering and is verified during decryption.

Each student has an individual encryption key derived from the master key using HKDF-SHA256. Ride details use the organizer's derived key, while each rider's flight information uses that rider's own derived key. This avoids storing a separate encryption key for every student.

Encrypted values are authenticated using their field and owner information. Moving a value into another field or another student's record causes authentication to fail rather than returning incorrect information.

Times, group size, status, airport, direction, destination category, transport, and flexibility minutes remain unencrypted because they support filtering, sorting, and other application operations.

The memberships table contains both plaintext and encrypted information. Membership identifiers and join timestamps remain plaintext, while each rider's flight information is encrypted. The organizer's ID on each ride also remains plaintext.

The join/leave history table remains unencrypted and stores ride identifiers, student identifiers, join/leave actions, and timestamps. Rider names and email addresses come from the users table, where they are encrypted per student (#73), and are read through `lib/db/directory.ts`.

A known limitation, RS-08 (issue #85), is that encrypted values are bound to their field and owner but not to a specific ride. This limitation is tracked for future correction.

If the master encryption key is permanently lost without a backup, the affected environment's encrypted ride information cannot be recovered. Secure backups are therefore necessary for recovery.
