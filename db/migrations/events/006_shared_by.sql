-- Events: which student shared an event from CareerHub or an MBA blast, on
-- /events/share (lib/events/share-event.ts). Used for the per-student daily
-- limit, for moderation, and to show "Shared by Sam R." on the event page.
-- Shared migration: announce in the group chat before it's merged to main.
--
-- Deleting the student's account keeps the event and clears this column,
-- like events.created_by. Only shared events (careerhub, blast) can have it.
-- Safe on databases with data: a nullable column, an index and a check.

alter table events add column if not exists shared_by integer references users (id) on delete set null;

alter table events drop constraint if exists events_shared_by_source;
alter table events add constraint events_shared_by_source
  check (shared_by is null or source in ('careerhub', 'blast'));

-- The daily limit counts a student's shares in the last 24 hours.
create index if not exists events_shared_by_created_idx on events (shared_by, created_at) where shared_by is not null;
