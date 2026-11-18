-- Events: a per-user limit on signing up for and leaving events (issue #72,
-- SA-33). Leaving deletes the sign-up row, so event_signups can't count
-- them; this table records one row per sign-up or leave that changed
-- something. lib/events/limits.ts counts the last hour per user and deletes
-- that user's older rows as they make new ones, so it stays small.
-- Shared migration: announce in the group chat and get Yerbatyr's review
-- before it's merged to main.
--
-- Safe on databases that already have data: it only adds a table and an
-- index. Only the user id, the kind of action and when; not which event.

create table if not exists event_signup_actions (
  id          integer generated always as identity primary key,
  user_id     integer not null references users (id) on delete cascade,
  action      text not null check (action in ('sign_up', 'leave')),
  created_at  timestamptz not null default now()
);

create index if not exists event_signup_actions_user_created_idx on event_signup_actions (user_id, created_at);
