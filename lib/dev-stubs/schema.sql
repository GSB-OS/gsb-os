-- TEMPORARY: replace when the foundation lands.
--
-- Stand-in users and groups tables, so events can reference them before
-- Yerbatyr's foundation migrations exist. Only the columns Events needs; no
-- passwords (sign-in is the dev-only test user switcher), and nothing
-- sensitive: no phone numbers, addresses, grades or financial data.

create table users (
  id          integer generated always as identity primary key,
  email       text not null unique check (email ~* '@(gsb\.)?stanford\.edu$'),
  name        text not null,
  role        text not null default 'student' check (role in ('student', 'group_leader', 'admin')),
  created_at  timestamptz not null default now()
);

create table groups (
  id          integer generated always as identity primary key,
  name        text not null,
  slug        text not null unique,
  created_at  timestamptz not null default now()
);
