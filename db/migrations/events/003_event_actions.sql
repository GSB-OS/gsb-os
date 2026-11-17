-- Events: a log of sign-up and leave requests, for the per-user limit
-- (lib/events/limits.ts: 30 an hour). Leaving deletes the sign-up row, so
-- the limit can't be counted from event_signups.
--
-- Only who, what and when: no event, no IP, nothing else. Rows older than a
-- day are deleted by the daily cron (pruneEventActions). Deleting an account
-- deletes its rows (on delete cascade).
--
-- Shared migration folder: announce it in the group chat before merging.

create table event_actions (
  id          bigint generated always as identity primary key,
  user_id     integer not null references users (id) on delete cascade,
  action      text not null check (action in ('sign_up', 'leave')),
  created_at  timestamptz not null default now()
);

create index event_actions_user_created_idx on event_actions (user_id, created_at);
