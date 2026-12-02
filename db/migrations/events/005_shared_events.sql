-- Events: events shared from other places by people, not imported daily
-- from a public calendar. Two kinds to start with:
--   'careerhub'  events from the GSB Career Management Center's CareerHub
--   'blast'      events announced in an MBA class blast email
-- An admin adds them on /events/shared (lib/events/shared-events.ts), and
-- later group leaders and students may too.
-- Shared migration: announce in the group chat and get Yerbatyr's review
-- before it's merged to main. Numbered 005 because open PRs (#117, #121)
-- each add an events/004.
--
-- posted_by is who shared it: the employer or club on CareerHub, or the
-- name the blast was sent under. Free text, never a user id, and only on
-- these two kinds. Like imported events, they have no capacity, organizer
-- or sign-ups here. A blast may have no link, so external_url is optional
-- for them (still https only, migration 003).
--
-- Safe on databases with data: it adds a nullable column and widens two
-- checks. Nothing is deleted or rewritten.

alter table events drop constraint if exists events_source_check;
alter table events add constraint events_source_check
  check (source in ('gsb_os', 'stanford_events', 'gsb_site', 'stanford_live', 'careerhub', 'blast'));

alter table events add column if not exists posted_by text
  check (posted_by is null or char_length(posted_by) between 1 and 120);

alter table events drop constraint if exists events_imported_shape;
alter table events add constraint events_imported_shape check (
  case
    when source = 'gsb_os' then
      external_id is null and external_url is null and last_imported_at is null and posted_by is null
    when source in ('careerhub', 'blast') then
      external_id is not null and posted_by is not null and capacity is null and created_by is null
    else
      external_id is not null and external_url is not null and capacity is null and created_by is null
      and posted_by is null
  end
);
