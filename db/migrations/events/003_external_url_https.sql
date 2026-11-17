-- Events: imported events may only link to https pages (issue #57, SA-17).
-- The importer already checks each link's host per source
-- (lib/events/import/); this makes the database refuse anything that isn't
-- https as well, such as http: or javascript: links.
-- Shared migration: announce in the group chat and get Yerbatyr's review
-- before it's merged to main.
--
-- Imported events have no sign-ups, capacity or organizer, and the next
-- daily import adds them again with a checked link. So any imported row with
-- a link that isn't https is deleted first, letting the constraint apply to
-- a database that already has such a row.

delete from events
 where source <> 'gsb_os'
   and external_url is not null
   and external_url not like 'https://%';

alter table events
  add constraint events_external_url_https check (external_url is null or external_url like 'https://%');
