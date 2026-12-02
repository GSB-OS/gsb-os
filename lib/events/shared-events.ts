// Events shared from other places: CareerHub listings and MBA blast emails
// (migration events/005). Today an admin pastes a JSON list on
// /events/shared (or runs npm run events:load-shared locally); the plan is to
// let group leaders and students share events the same way later.
//
// The list is checked as a whole before anything is saved: one bad entry
// means nothing is saved, and every problem is reported. Saving upserts by
// (source, external id), so sharing the same list again updates instead of
// duplicating. It never deletes: a shared event stays until an admin
// removes it.
//
// What comes in is someone else's text, so it's stored as plain text (React
// escapes it) and links must be https with no user name, password or port.

import type { Db } from './foundation.ts';
import { CATEGORIES, type Category } from './validation.js';

export const SHARED_SOURCES = ['careerhub', 'blast', 'other'] as const;
export type SharedSource = (typeof SHARED_SOURCES)[number];

export const SHARED_LIMITS = Object.freeze({
  events: 200,
  title: 120,
  description: 1000,
  location: 200,
  postedBy: 120,
  url: 2000,
  /** The longest event: a multi-day trip. */
  days: 14,
});

export type SharedEvent = {
  source: SharedSource;
  externalId: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  description: string | null;
  url: string | null;
  postedBy: string;
  category: Category;
  status: 'scheduled' | 'cancelled';
  /** Optional: when sign-ups close. */
  signupDeadline: Date | null;
};

export type ParseResult = { ok: true; events: SharedEvent[] } | { ok: false; errors: string[] };

const DAY_MS = 24 * 60 * 60 * 1000;
const ID = /^[A-Za-z0-9._:-]{1,100}$/;
/** An ISO 8601 date and time with an explicit offset, so times are never read in the server's zone. */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

/** A link that's safe to show, or null. */
export function safeLink(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > SHARED_LIMITS.url) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Checks a pasted list. Every entry is checked, and every problem is listed with its entry number. */
export function parseSharedEvents(input: unknown): ParseResult {
  let list = input;
  if (typeof input === 'string') {
    try {
      list = JSON.parse(input);
    } catch {
      return { ok: false, errors: ["That isn't valid JSON. Paste the whole list, starting with [ and ending with ]."] };
    }
  }
  if (!Array.isArray(list)) return { ok: false, errors: ['Paste a list of events: it starts with [ and ends with ].'] };
  if (list.length === 0) return { ok: false, errors: ['The list is empty.'] };
  if (list.length > SHARED_LIMITS.events) {
    return { ok: false, errors: [`Share up to ${SHARED_LIMITS.events} events at a time.`] };
  }

  const errors: string[] = [];
  const events: SharedEvent[] = [];
  const seen = new Set<string>();
  list.forEach((raw, i) => {
    const at = `Event ${i + 1}`;
    const e = (raw ?? {}) as Record<string, unknown>;
    const problems: string[] = [];
    const source = e.source as SharedSource;
    if (!(SHARED_SOURCES as readonly unknown[]).includes(source)) problems.push(`source must be ${SHARED_SOURCES.join(' or ')}`);
    const externalId = typeof e.externalId === 'string' ? e.externalId.trim() : '';
    if (!ID.test(externalId)) problems.push('externalId must be 1 to 100 letters, digits, dots, colons, dashes or underscores');
    const title = text(e.title);
    if (title.length < 3 || title.length > SHARED_LIMITS.title) problems.push(`title must be 3 to ${SHARED_LIMITS.title} characters`);
    const startsAt = typeof e.startsAt === 'string' && ISO.test(e.startsAt) ? new Date(e.startsAt) : null;
    const endsAt = typeof e.endsAt === 'string' && ISO.test(e.endsAt) ? new Date(e.endsAt) : null;
    if (!startsAt || Number.isNaN(startsAt.getTime())) problems.push('startsAt must be a date and time with its offset, like 2027-01-06T09:30:00-08:00');
    if (!endsAt || Number.isNaN(endsAt.getTime())) problems.push('endsAt must be a date and time with its offset');
    if (startsAt && endsAt && !(endsAt > startsAt)) problems.push('endsAt must be after startsAt');
    if (startsAt && endsAt && endsAt.getTime() - startsAt.getTime() > SHARED_LIMITS.days * DAY_MS) {
      problems.push(`an event can last up to ${SHARED_LIMITS.days} days`);
    }
    const location = text(e.location);
    if (location.length > SHARED_LIMITS.location) problems.push(`location must be ${SHARED_LIMITS.location} characters or fewer`);
    const description = typeof e.description === 'string' ? e.description.trim() : '';
    if (description.length > SHARED_LIMITS.description) {
      problems.push(`description must be ${SHARED_LIMITS.description} characters or fewer`);
    }
    const postedBy = text(e.postedBy);
    if (postedBy.length < 1 || postedBy.length > SHARED_LIMITS.postedBy) problems.push(`postedBy must be 1 to ${SHARED_LIMITS.postedBy} characters`);
    const category = e.category as Category;
    if (!(CATEGORIES as readonly unknown[]).includes(category)) problems.push(`category must be ${CATEGORIES.join(', ')}`);
    let url: string | null = null;
    if (e.url !== undefined && e.url !== null && e.url !== '') {
      url = safeLink(e.url);
      if (!url) problems.push('url must be an https link');
    }
    if (source === 'careerhub' && !url) problems.push('a CareerHub event needs its CareerHub link');
    let signupDeadline: Date | null = null;
    if (e.signupDeadline !== undefined && e.signupDeadline !== null && e.signupDeadline !== '') {
      signupDeadline = typeof e.signupDeadline === 'string' && ISO.test(e.signupDeadline) ? new Date(e.signupDeadline) : null;
      if (!signupDeadline || Number.isNaN(signupDeadline.getTime())) problems.push('signupDeadline must be a date and time with its offset');
      else if (endsAt && signupDeadline >= endsAt) problems.push('signupDeadline must be before endsAt');
    }
    const status = e.status === undefined ? 'scheduled' : e.status;
    if (status !== 'scheduled' && status !== 'cancelled') problems.push('status must be scheduled or cancelled');
    const key = `${source}/${externalId}`;
    if (seen.has(key)) problems.push(`${externalId} appears twice`);
    seen.add(key);

    if (problems.length) errors.push(`${at}${title ? ` (${title.slice(0, 40)})` : ''}: ${problems.join('; ')}.`);
    else {
      events.push({
        source, externalId, title, startsAt: startsAt!, endsAt: endsAt!, location: location || null,
        description: description || null, url, postedBy, category, status: status as SharedEvent['status'], signupDeadline,
      });
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, events };
}

/** Saves checked events in one transaction. */
export async function saveSharedEvents(
  db: Db,
  events: SharedEvent[],
  { now }: { now: Date },
): Promise<{ added: number; updated: number }> {
  return db.transaction(async (tx) => {
    let added = 0;
    let updated = 0;
    for (const e of events) {
      const [row] = await tx.query<{ inserted: boolean }>(
        `insert into events (source, external_id, external_url, title, description, category, location,
                             starts_at, ends_at, status, posted_by, last_imported_at, signup_deadline)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         on conflict (source, external_id) do update set
           external_url = excluded.external_url, title = excluded.title, description = excluded.description,
           category = excluded.category, location = excluded.location, starts_at = excluded.starts_at,
           ends_at = excluded.ends_at, status = excluded.status, posted_by = excluded.posted_by,
           last_imported_at = excluded.last_imported_at, signup_deadline = excluded.signup_deadline, updated_at = now()
         returning (xmax = 0) as inserted`,
        [e.source, e.externalId, e.url, e.title, e.description, e.category, e.location, e.startsAt, e.endsAt, e.status, e.postedBy, now, e.signupDeadline],
      );
      if (row.inserted) added++;
      else updated++;
    }
    return { added, updated };
  });
}
