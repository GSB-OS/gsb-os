// The daily Events import: npm run events:import, and the Vercel cron at
// /api/cron/import-events. Fills Events with public GSB events from
// events.stanford.edu and www.gsb.stanford.edu/events, and checks whether
// live.stanford.edu allows us yet (its robots.txt doesn't; see
// stanford-live.js).
//
// - Each source runs and saves on its own: one failing never stops the
//   others, and a failed source's events are left as they were (nothing is
//   removed on a failed run).
// - GSB website events that already came from events.stanford.edu (same
//   title and start time) are skipped. If events.stanford.edu failed this
//   run, its events from the last good run are used for that check.
// - Hard caps (limits.js): requests, time and response size per run, and at
//   most maxEventsPerSource events saved per source (the soonest). A capped
//   source says so in its summary note.
// - Returns, and logs, a summary of counts per source.

import type { Db } from '../foundation.ts';
import { PoliteClient } from './http.js';
import { fetchStanfordEvents } from './stanford-events.js';
import { fetchGsbSite } from './gsb-site.js';
import { checkStanfordLive } from './stanford-live.js';
import { importWindow, type ImportSource } from './shared.js';
import { normalizeTitle } from './text.js';
import { saveImportedEvents, storedEvents } from './store.ts';
import { capEvents, earlier } from './limits.js';

export type SourceSummary = {
  source: ImportSource;
  status: 'ok' | 'failed' | 'skipped';
  /** Records read from the source (before filtering). */
  fetched: number;
  /** Events saved this run (added + updated). */
  imported: number;
  added: number;
  updated: number;
  removed: number;
  /** GSB website only: events skipped because events.stanford.edu has them. */
  duplicates?: number;
  /**
   * Events whose link wasn't an https page on the source's own site.
   * stanford_events skips them. gsb_site keeps them and links to the GSB
   * events listing instead.
   */
  badLinks?: number;
  /** Why it failed or was skipped. */
  note?: string;
};

export type ImportSummary = { startedAt: Date; finishedAt: Date; sources: SourceSummary[] };

/** Our own minimum gap between requests, per site; robots.txt can only make it longer. */
export const MIN_DELAY_SECONDS = Object.freeze({
  'events.stanford.edu': 1,
  'www.gsb.stanford.edu': 10,
  'live.stanford.edu': 10,
});

const empty = (source: ImportSource, status: SourceSummary['status'], note?: string): SourceSummary => ({
  source, status, fetched: 0, imported: 0, added: 0, updated: 0, removed: 0, ...(note ? { note } : {}),
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const key = (title: string, startsAt: Date) => `${normalizeTitle(title)}|${startsAt.getTime()}`;

type Client = Pick<PoliteClient, 'getText' | 'getJson' | 'isAllowed'>;

export async function runImport(
  db: Db,
  {
    now = new Date(),
    client = new PoliteClient({ minDelaySeconds: { ...MIN_DELAY_SECONDS } }),
    log = (line: string) => console.log(line),
  }: { now?: Date; client?: Client; log?: (line: string) => void } = {},
): Promise<ImportSummary> {
  const startedAt = new Date();
  const window = importWindow(now);
  const saveOptions = { now, windowStart: window.start };
  /** "kept the soonest 300 of 412 events; stored events from 2026-12-02T08:00:00.000Z on left unchanged" */
  const capNote = (kept: number, dropped: number, coveredUntil: Date | null) =>
    coveredUntil
      ? `${dropped ? `kept the soonest ${kept} of ${kept + dropped} events` : 'listing page cap reached'}; ` +
        `stored events from ${coveredUntil.toISOString()} on left unchanged`
      : undefined;

  // 1. events.stanford.edu
  const stanford = (async () => {
    try {
      const result = await fetchStanfordEvents(client, { now });
      const capped = capEvents(result.events);
      const counts = await saveImportedEvents(db, 'stanford_events', capped.events, { ...saveOptions, coveredUntil: capped.coveredUntil });
      log(
        `stanford_events: ${result.gsbDepartments.length} GSB departments; ` +
          `${result.events.length} GSB events of ${result.seen} in the next 30 days ` +
          `(skipped ${result.skipped.private} private, ${result.skipped.rejected} rejected, ` +
          `${result.skipped.badLink} with a link off events.stanford.edu)`,
      );
      return {
        summary: {
          source: 'stanford_events', status: 'ok', fetched: result.seen, imported: capped.events.length,
          badLinks: result.skipped.badLink, ...counts,
          ...(capped.dropped ? { note: capNote(capped.events.length, capped.dropped, capped.coveredUntil) } : {}),
        } as SourceSummary,
        keys: new Set(result.events.map((e) => key(e.title, e.startsAt))),
      };
    } catch (e) {
      return { summary: empty('stanford_events', 'failed', message(e)), keys: null };
    }
  })();

  // Titles and start times already on events.stanford.edu, for the GSB website's dedupe.
  let known: Promise<Set<string>> | null = null;
  const alreadyListed = () =>
    (known ??= stanford.then(async (s) =>
      s.keys ?? new Set((await storedEvents(db, 'stanford_events', { from: window.start })).map((e) => key(e.title, e.startsAt))),
    ));

  // 2. www.gsb.stanford.edu/events (runs alongside; waits for 1 only to dedupe)
  const gsb = (async (): Promise<SourceSummary> => {
    try {
      const result = await fetchGsbSite(client, {
        now,
        skip: async (title, startsAt) => (await alreadyListed()).has(key(title, startsAt)),
      });
      const capped = capEvents(result.events);
      const coveredUntil = earlier(result.coveredUntil, capped.coveredUntil);
      const counts = await saveImportedEvents(db, 'gsb_site', capped.events, { ...saveOptions, coveredUntil });
      log(
        `gsb_site: read the listing and ${result.pagesRead} event pages` +
          (result.listingOnly ? ` (${result.listingOnly} more from the listing only)` : ''),
      );
      const note = capNote(capped.events.length, capped.dropped, coveredUntil);
      return {
        source: 'gsb_site', status: 'ok', fetched: result.seen, imported: capped.events.length,
        duplicates: result.duplicates, badLinks: result.linksReplaced, ...counts, ...(note ? { note } : {}),
      };
    } catch (e) {
      return empty('gsb_site', 'failed', message(e));
    }
  })();

  // 3. live.stanford.edu: robots.txt check only
  const live = (async (): Promise<SourceSummary> => {
    try {
      const { allowed } = await checkStanfordLive(client);
      return empty(
        'stanford_live',
        'skipped',
        allowed
          ? 'robots.txt now allows GSB-OS-student-project, but the Stanford Live parser is not built yet'
          : 'robots.txt disallows GSB-OS-student-project (User-agent: * / Disallow: /)',
      );
    } catch (e) {
      return empty('stanford_live', 'failed', message(e));
    }
  })();

  const sources = [(await stanford).summary, await gsb, await live];
  for (const s of sources) log(summaryLine(s));
  return { startedAt, finishedAt: new Date(), sources };
}

/**
 * "gsb_site: ok · 4 imported (1 added, 3 updated, 0 removed) · 1 already on
 * stanford_events · 1 link off www.gsb.stanford.edu replaced by the events listing"
 */
export function summaryLine(s: SourceSummary): string {
  if (s.status !== 'ok') return `${s.source}: ${s.status}${s.note ? ` · ${s.note}` : ''}`;
  const parts = [
    `${s.source}: ok`,
    `${s.imported} imported (${s.added} added, ${s.updated} updated, ${s.removed} removed)`,
  ];
  if (s.duplicates) parts.push(`${s.duplicates} already on stanford_events`);
  if (s.note) parts.push(s.note);
  if (s.badLinks) {
    const n = s.badLinks;
    parts.push(
      s.source === 'gsb_site'
        ? `${n} ${n === 1 ? 'link' : 'links'} off www.gsb.stanford.edu replaced by the events listing`
        : `${n} skipped for a link off events.stanford.edu`,
    );
  }
  return parts.join(' · ');
}
