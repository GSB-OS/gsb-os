-- Foundation: sign-in and sign-up limits, seed tracking and the session idle
-- timeout (issues #43, #45, #51).
-- Shared migration (Yerbatyr). Announce changes in the group chat first.
--
-- Safe to run on dev databases that already have data. It adds a table, two
-- columns and their indexes, and deletes or rewrites nothing.

-- #43: recent sign-in and sign-up attempts, one row per action and key.
-- key_hash is an HMAC-SHA256 of the IP address or the email, keyed with
-- EMAIL_INDEX_KEY (limitKey in lib/auth/rate-limit.ts), so no raw IP or email
-- is stored here. A row covers one window. When the window has passed, the
-- next attempt starts a new one with a count of 1. lib/auth/rate-limit.ts
-- deletes rows whose window ended long ago.
create table if not exists auth_limits (
  action        text not null check (action in ('sign_in_ip', 'sign_in_email', 'sign_up_ip', 'sign_up_email')),
  key_hash      text not null,
  window_start  timestamptz not null,
  count         integer not null check (count > 0),
  primary key (action, key_hash)
);

create index if not exists auth_limits_window_start_idx on auth_limits (window_start);

-- #45: true for users the seed script created. The seed only ever changes the
-- role or password of these rows, never of an account someone signed up for.
-- Emails are encrypted (002), so SQL can't tell which existing rows are the
-- old seed's test users. lib/db/seed.ts finds them through the email hash and
-- marks them the next time it runs.
alter table users add column if not exists seeded boolean not null default false;

-- #51: when the session was last used. lib/auth/session.ts ends sessions
-- that go unused for 7 days and updates this at most once an hour.
alter table sessions add column if not exists last_seen_at timestamptz not null default now();

create index if not exists sessions_last_seen_at_idx on sessions (last_seen_at);

-- #49 (one account per Stanford address) has no step here. Emails are
-- encrypted (002), so SQL can't read or rewrite them. The app canonicalizes
-- every new email before hashing it (canonicalEmail in lib/auth/email.ts), so
-- name@gsb.stanford.edu and name@stanford.edu get the same users.email_hash.
-- Rows hashed earlier from the address as typed keep that hash. Sign-in and
-- sign-up look up both forms of an address (emailHashes in lib/db/users.ts),
-- so those accounts still sign in and can't be signed up for a second time.
