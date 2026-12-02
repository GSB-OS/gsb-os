-- Saved events: the star on event cards and event pages, listed under
-- "Saved" on My events (user test, Dec 2). Most events sign up somewhere
-- else (CareerHub, Partiful), so "Going" was nearly always empty.
--
-- Only who saved which event, never shown to anyone else. Deleting the
-- account or the event deletes its rows.

create table if not exists event_saves (
  user_id     integer not null references users (id) on delete cascade,
  event_id    integer not null references events (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index if not exists event_saves_event_id_idx on event_saves (event_id);
