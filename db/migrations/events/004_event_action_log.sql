-- Events: a log of sign-up and leave actions, for the per-user limit of 30
-- an hour (lib/events/limits.ts; issue #72, SA-33). Leaving deletes the
-- sign-up row, so event_signups can't be counted for this.
-- Shared migration: announce in the group chat and get Yerbatyr's review
-- before it's merged to main.
--
-- Holds only who did which action when, never which event. The daily cron
-- (/api/cron/import-events) deletes rows older than a day, and deleting an
-- account deletes its rows (cascade).

create table event_action_log (
  id          bigint generated always as identity primary key,
  user_id     integer not null references users (id) on delete cascade,
  action      text not null check (action in ('signup', 'leave')),
  created_at  timestamptz not null default now()
);

create index event_action_log_user_id_created_at_idx on event_action_log (user_id, created_at);
