// Saves one source's imported events: upsert by (source, external_id), then
// remove that source's events that are no longer listed.
//
// Removal only covers events that start on or after the start of the import
// window (Pacific midnight today) and, when a cap cut the source's list short
// (limits.js), before `coveredUntil`: events after it weren't checked. Past events aren't in the source's
// upcoming list any more, but they did happen, so they stay.
//
// Runs in one transaction per source, so a failure leaves that source's
// events exactly as they were.

import type { Db } from '../foundation.ts';
import type { ImportedEvent, ImportSource } from './shared.js';

export type SaveCounts = { added: number; updated: number; removed: number };

export async function saveImportedEvents(
  db: Db,
  source: ImportSource,
  events: ImportedEvent[],
  { now, windowStart, coveredUntil = null }: { now: Date; windowStart: Date; coveredUntil?: Date | null },
): Promise<SaveCounts> {
  // One row per external id (the last one wins if a source repeats itself).
  const unique = [...new Map(events.filter((e) => e.source === source).map((e) => [e.externalId, e])).values()];
  return db.transaction(async (tx) => {
    let added = 0;
    let updated = 0;
    for (const e of unique) {
      const [row] = await tx.query<{ inserted: boolean }>(
        `insert into events (source, external_id, external_url, title, description, category, location,
                             starts_at, ends_at, status, last_imported_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (source, external_id) do update set
           external_url = excluded.external_url, title = excluded.title, description = excluded.description,
           category = excluded.category, location = excluded.location, starts_at = excluded.starts_at,
           ends_at = excluded.ends_at, status = excluded.status, last_imported_at = excluded.last_imported_at,
           updated_at = now()
         returning (xmax = 0) as inserted`,
        [
          source, e.externalId, e.externalUrl, e.title, e.description, e.category, e.location,
          e.startsAt, e.endsAt, e.status, now,
        ],
      );
      if (row.inserted) added++;
      else updated++;
    }
    const removed = await tx.query<{ id: number }>(
      `delete from events
        where source = $1 and starts_at >= $2 and not (external_id = any($3::text[]))
          and ($4::timestamptz is null or starts_at < $4)
        returning id`,
      [source, windowStart, unique.map((e) => e.externalId), coveredUntil],
    );
    return { added, updated, removed: removed.length };
  });
}

/** This source's events from earlier runs that start on or after `from`. */
export async function storedEvents(
  db: Db,
  source: ImportSource,
  { from }: { from: Date },
): Promise<{ title: string; startsAt: Date }[]> {
  const rows = await db.query<{ title: string; starts_at: Date | string }>(
    'select title, starts_at from events where source = $1 and starts_at >= $2',
    [source, from],
  );
  return rows.map((r) => ({ title: r.title, startsAt: new Date(r.starts_at) }));
}
