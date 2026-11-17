-- Foundation: encrypt users' email and name (SA-12, issue #52).
-- Shared migration (Yerbatyr). Announce changes in the group chat first.
--
-- New columns:
--   data_key    the student's own data key, encrypted with the master key
--   email_enc   email, AES-256-GCM with the data key
--   name_enc    name, AES-256-GCM with the data key
--   email_hash  HMAC-SHA256 of the normalized email, for sign-in lookups and
--               one account per email
--
-- SQL can't encrypt, so rows that already exist keep their plain email and
-- name until `npm run db:migrate` (which runs right after this file) encrypts
-- them and clears the plain columns. The check below only allows those two
-- shapes. A later migration drops the plain columns once every database has
-- been migrated.
--
-- The Stanford-domain check moves to the app (lib/auth/email.ts): the
-- database can't read an encrypted email.

alter table users add column if not exists data_key text;
alter table users add column if not exists email_enc text;
alter table users add column if not exists name_enc text;
alter table users add column if not exists email_hash text;

create unique index if not exists users_email_hash_key on users (email_hash);

alter table users alter column email drop not null;
alter table users alter column name drop not null;
alter table users drop constraint if exists users_email_check;

alter table users add constraint users_encrypted_check check (
  -- Encrypted: no plain email or name left.
  (data_key is not null and email_enc is not null and name_enc is not null and email_hash is not null
    and email is null and name is null)
  -- Not yet encrypted (existing rows, until db:migrate finishes).
  or (data_key is null and email_enc is null and name_enc is null and email_hash is null
    and email is not null and name is not null)
);
