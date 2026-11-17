-- Events: where an event comes from. Events created in GSB OS are 'gsb_os';
-- the daily importer (lib/events/import/) adds public GSB events from
-- events.stanford.edu ('stanford_events'), www.gsb.stanford.edu/events
-- ('gsb_site') and live.stanford.edu ('stanford_live').
-- Shared migration: announce in the group chat and get Yerbatyr's review
-- before it's merged to main.
--
-- Imported events store only title, times, location name, a short
-- plain-text excerpt (in `description`) and the link. Sign-up happens on the
-- source site, so they never have a capacity, an organizer or sign-ups here.

alter table events
  add column source           text not null default 'gsb_os'
    check (source in ('gsb_os', 'stanford_events', 'gsb_site', 'stanford_live')),
  add column external_id      text,
  add column external_url     text,
  add column last_imported_at timestamptz;

alter table events
  add constraint events_source_external_id_key unique (source, external_id),
  add constraint events_imported_shape check (
    case when source = 'gsb_os'
      then external_id is null and external_url is null and last_imported_at is null
      else external_id is not null and external_url is not null and capacity is null and created_by is null
    end
  );

-- The source filter (Group events / Stanford calendars) on the list and calendar.
create index events_source_starts_at_idx on events (source, starts_at);
