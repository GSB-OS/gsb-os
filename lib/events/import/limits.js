// Hard caps on the daily Events import, in one place, so a source that
// suddenly lists far more events (or a slow or misbehaving server) can never
// make a run hammer a Stanford site, run past Vercel's function limit or
// fill the database.
//
// What happens when a cap is reached:
// - Requests (count, time budget, response size): the source fails for this
//   run and its events are left exactly as they were. Nothing is removed.
// - Events per source and GSB listing pages: the soonest events are kept and
//   the run notes how far its data reaches (`coveredUntil`). Stored events
//   after that point are kept, not removed as "no longer listed".
// - GSB event pages: the rest are imported from the listing alone.
// - Localist pages: the source fails (a partial Localist list isn't
//   guaranteed to be in date order, so it can't say how far it reaches).

export const IMPORT_LIMITS = Object.freeze({
  /** Events saved per source per run (the soonest ones). */
  maxEventsPerSource: 300,
  /** events.stanford.edu: records per API page, and pages per list (3,000 records, far more than 30 days ever has). */
  localistPageSize: 100,
  localistMaxPages: 30,
  /** www.gsb.stanford.edu: listing pages, and event pages read for details. */
  gsbMaxListingPages: 5,
  gsbMaxEventPages: 15,
  /** Each request, from sending to the last byte. */
  requestTimeoutMs: 15_000,
  /** Largest response body read (the GSB listing is about 100 KB). */
  maxResponseBytes: 2_000_000,
  /**
   * Requests per site per run, robots.txt and retries included: room for
   * events.stanford.edu's departments and 30 event pages, with retries.
   */
  maxRequestsPerHost: 80,
  /**
   * The whole run. Vercel stops the cron function at 300 s (maxDuration in
   * app/api/cron/import-events/route.ts); no new request starts after this, so
   * the run can still save and report. gsb.stanford.edu's 10 s crawl delay
   * means its worst case is 1 robots.txt + 5 listing + 15 event pages = 21
   * requests, about 210 s.
   */
  runBudgetMs: 240_000,
});

/** A cap was reached; the source stops and nothing of it is saved this run. */
export class ImportLimitError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'ImportLimitError';
  }
}

/**
 * The soonest `max` events. When some are dropped, `coveredUntil` is the
 * start of the first one dropped: the saved list is complete only before it.
 * @template {{ startsAt: Date }} T
 * @param {T[]} events
 * @param {number} [max]
 * @returns {{ events: T[], coveredUntil: Date | null, dropped: number }}
 */
export function capEvents(events, max = IMPORT_LIMITS.maxEventsPerSource) {
  if (events.length <= max) return { events, coveredUntil: null, dropped: 0 };
  const sorted = [...events].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return { events: sorted.slice(0, max), coveredUntil: sorted[max].startsAt, dropped: events.length - max };
}

/**
 * The earlier of two "covered until" dates (null means no limit).
 * @param {Date | null} a
 * @param {Date | null} b
 */
export function earlier(a, b) {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}
