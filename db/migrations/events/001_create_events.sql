-- Events and Calendar: events and sign-ups.
-- Schema from docs/modules/events.md ("Data model"). Shared migration: announce
-- in the group chat and get Yerbatyr's review before it's merged to main.
--
-- No phone numbers, home addresses or payment data. `location` is a campus
-- room or venue name. "Going" counts, spots left and waitlist positions are
-- computed by queries, never stored.

create table events (
  id            integer generated always as identity primary key,
  title         text not null,
  description   text,
  category      text not null check (category in ('academic', 'social', 'sports', 'career')),
  group_id      integer references groups (id) on delete set null,
  created_by    integer references users (id) on delete set null,
  location      text,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  capacity      integer check (capacity > 0),
  status        text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table event_signups (
  id            integer generated always as identity primary key,
  event_id      integer not null references events (id) on delete cascade,
  user_id       integer not null references users (id) on delete cascade,
  status        text not null check (status in ('going', 'waitlist')),
  created_at    timestamptz not null default now(),
  unique (event_id, user_id)
);

create index events_starts_at_idx on events (starts_at);
create index events_category_starts_at_idx on events (category, starts_at);
create index event_signups_event_status_created_idx on event_signups (event_id, status, created_at);
