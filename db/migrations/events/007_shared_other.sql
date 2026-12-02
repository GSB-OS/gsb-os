-- Events: a third kind of shared event, 'other', for events a student saw
-- somewhere other than an MBA blast or CareerHub (a Partiful page, a club's
-- site, a poster). Same rules as 'careerhub' and 'blast' (migrations 005
-- and 006): who posted it is required, no capacity or organizer, and only
-- these three kinds can record who shared them.
-- Shared migration: announce in the group chat before it's merged to main.
-- Safe on databases with data: it only widens checks.

alter table events drop constraint if exists events_source_check;
alter table events add constraint events_source_check
  check (source in ('gsb_os', 'stanford_events', 'gsb_site', 'stanford_live', 'careerhub', 'blast', 'other'));

alter table events drop constraint if exists events_imported_shape;
alter table events add constraint events_imported_shape check (
  case
    when source = 'gsb_os' then
      external_id is null and external_url is null and last_imported_at is null and posted_by is null
    when source in ('careerhub', 'blast', 'other') then
      external_id is not null and posted_by is not null and capacity is null and created_by is null
    else
      external_id is not null and external_url is not null and capacity is null and created_by is null
      and posted_by is null
  end
);

alter table events drop constraint if exists events_shared_by_source;
alter table events add constraint events_shared_by_source
  check (shared_by is null or source in ('careerhub', 'blast', 'other'));
