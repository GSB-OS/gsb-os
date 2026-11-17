-- Foundation: users, sessions and groups.
-- Shared migration (Yerbatyr). Announce changes in the group chat first.
--
-- Written with "if not exists" so it also applies cleanly to dev databases
-- that already have users and groups from the old stand-in schema
-- (lib/dev-stubs/schema.sql): those just gain password_hash and sessions.
--
-- Nothing sensitive is stored: no phone numbers, addresses, grades or
-- financial data. Passwords are argon2id hashes and session tokens are stored
-- only as SHA-256 hashes, so neither can be read back from the database.

create table if not exists users (
  id          integer generated always as identity primary key,
  email       text not null unique check (email ~* '@(gsb\.)?stanford\.edu$'),
  name        text not null,
  role        text not null default 'student' check (role in ('student', 'group_leader', 'admin')),
  created_at  timestamptz not null default now()
);

-- Null for seeded users without a password; they can't sign in.
alter table users add column if not exists password_hash text;

-- Emails are stored lowercased by the app; this also stops two rows that
-- differ only in case.
create unique index if not exists users_email_lower_key on users (lower(email));

create table if not exists sessions (
  token_hash  text primary key,
  user_id     integer not null references users (id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

create index if not exists sessions_user_id_idx on sessions (user_id);
create index if not exists sessions_expires_at_idx on sessions (expires_at);

create table if not exists groups (
  id          integer generated always as identity primary key,
  name        text not null,
  slug        text not null unique,
  created_at  timestamptz not null default now()
);
