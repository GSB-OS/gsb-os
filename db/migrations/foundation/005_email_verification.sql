-- Foundation: proving a student owns their Stanford email (issues #42 and
-- #50, SA-02 and SA-10).
-- Shared migration (Yerbatyr). Announce changes in the group chat first.
--
-- Safe to run on databases that already have data. It adds a column, a table
-- and their indexes, marks every existing account as verified, and widens the
-- auth_limits check for the new limits. It deletes nothing.

-- When the student opened their verification link. Null means the account
-- isn't verified yet: it can't sign in and has no sessions
-- (lib/auth/accounts.ts, lib/auth/session.ts).
alter table users add column if not exists email_verified_at timestamptz;

-- Everyone who already has an account keeps it working. Accounts created
-- later by sign-up start unverified.
update users set email_verified_at = created_at where email_verified_at is null;

-- One row per verification link sent. Only the SHA-256 of the token is
-- stored, as for sessions, so a copy of the database can't be used to verify
-- an address. A link works once (used_at) and only until expires_at (30
-- minutes, lib/auth/verification.ts). Deleting the user deletes their rows.
create table if not exists email_verification_tokens (
  token_hash  text primary key,
  user_id     integer not null references users (id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists email_verification_tokens_user_id_idx on email_verification_tokens (user_id);
create index if not exists email_verification_tokens_expires_at_idx on email_verification_tokens (expires_at);

-- New attempt limits (lib/auth/rate-limit.ts): finishing sign-up from a link,
-- per IP address and per link, and asking for the link again, per IP address
-- and per email.
alter table auth_limits drop constraint if exists auth_limits_action_check;
alter table auth_limits add constraint auth_limits_action_check check (action in (
  'sign_in_ip', 'sign_in_email', 'sign_up_ip', 'sign_up_email',
  'verify_ip', 'verify_token', 'resend_ip', 'resend_email'
));
