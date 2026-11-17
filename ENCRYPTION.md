# Encryption

We hash passwords using Argon2id and store only SHA-256 hashes of session tokens. All database connections require TLS, and Neon encrypts data at rest.

We now have application-level encryption (#73). Each student has a separate data key protected by a master key. Names and emails are encrypted field by field, and emails are looked up using a keyed hash.

This limits how much information is exposed if an individual user's key is compromised.

Rideshare data will also be encrypted (#87). Events, Marketplace listings, and reviews are still stored in plain text, so extending encryption to these modules remains a priority.

Encryption keys are stored separately from the database in environment variables. Yerbatyr owns the encryption foundation, while each module is responsible for protecting its own user data.
