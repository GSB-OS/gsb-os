// "Share an event" (/events/share): any signed-in student adds an event they
// saw in an MBA blast or on CareerHub, by hand or from its calendar invite
// (ics-import.js). It's saved like the admin's shared events
// (shared-events.ts), plus who shared it (events.shared_by, migration 006).
//
// - Sharing something that's already there doesn't change it: the same
//   invite (same UID and date), or the same title at the same time, is
//   skipped. So nobody can edit an event someone else shared by sharing it
//   "again". Admins fix or remove events.
// - At most SHARE_LIMITS.perDay events per student in any 24 hours.

import crypto from 'node:crypto';
import type { Db, User } from './foundation.ts';
import { parseDateTimeLocal, pacificToUtc } from './calendar.js';
import { CATEGORIES, type Category } from './validation.js';
import { SHARED_LIMITS, SHARED_SOURCES, safeLink, type SharedSource } from './shared-events.ts';

export const SHARE_LIMITS = Object.freeze({ perDay: 20, occurrences: 15 });

export type ShareField =
  | 'source' | 'title' | 'category' | 'startsAt' | 'endsAt' | 'signupDeadline' | 'location' | 'url' | 'postedBy' | 'description';
export type ShareInput = Partial<Record<ShareField | 'occurrences' | 'uid', unknown>>;

export type ShareReady = {
  source: SharedSource;
  title: string;
  category: Category;
  location: string | null;
  url: string | null;
  postedBy: string;
  description: string | null;
  occurrences: { startsAt: Date; endsAt: Date }[];
  /** When sign-ups close (optional), the same for every date. */
  signupDeadline: Date | null;
  uid: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const clean = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

function localTime(v: unknown): Date | null {
  const p = parseDateTimeLocal(v);
  if (!p) return null;
  try {
    return pacificToUtc(p);
  } catch {
    return null;
  }
}

/** Checks the form. Messages follow design-system/voice-and-writing.md. */
export function checkShare(
  input: ShareInput,
  { now }: { now: Date },
): { ok: true; value: ShareReady } | { ok: false; errors: Partial<Record<ShareField, string>> } {
  const errors: Partial<Record<ShareField, string>> = {};
  const source = input.source as SharedSource;
  if (!(SHARED_SOURCES as readonly unknown[]).includes(source)) errors.source = 'Choose where you saw it.';
  const title = clean(input.title);
  if (title.length < 3 || title.length > SHARED_LIMITS.title) errors.title = `Enter a title of 3 to ${SHARED_LIMITS.title} characters.`;
  const category = input.category as Category;
  if (!(CATEGORIES as readonly unknown[]).includes(category)) errors.category = 'Choose a category.';
  const postedBy = clean(input.postedBy);
  if (!postedBy) errors.postedBy = 'Enter who posted it: the club, company or person.';
  else if (postedBy.length > SHARED_LIMITS.postedBy) errors.postedBy = `Use ${SHARED_LIMITS.postedBy} characters or fewer.`;
  const location = clean(input.location);
  if (location.length > SHARED_LIMITS.location) errors.location = `Use ${SHARED_LIMITS.location} characters or fewer.`;
  const description = typeof input.description === 'string' ? input.description.replace(/\r\n/g, '\n').trim() : '';
  if (description.length > SHARED_LIMITS.description) errors.description = `Use ${SHARED_LIMITS.description} characters or fewer.`;
  const rawUrl = clean(input.url);
  const url = rawUrl ? safeLink(rawUrl) : null;
  if (rawUrl && !url) errors.url = 'Use a full link that starts with https://.';
  if (!errors.source && source === 'careerhub' && !url) errors.url = 'Add the event’s CareerHub link.';

  // Dates: from an invite (a list, possibly repeating) or typed in.
  let occurrences: { startsAt: Date; endsAt: Date }[] = [];
  if (typeof input.occurrences === 'string' && input.occurrences) {
    let list: unknown;
    try {
      list = JSON.parse(input.occurrences);
    } catch {
      list = null;
    }
    if (!Array.isArray(list) || list.length === 0 || list.length > SHARE_LIMITS.occurrences) {
      errors.startsAt = 'Read the invite again, or enter the date by hand.';
    } else {
      for (const o of list) {
        const s = new Date((o as { startsAt?: string })?.startsAt ?? '');
        const e = new Date((o as { endsAt?: string })?.endsAt ?? '');
        if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || !(e > s) || e.getTime() - s.getTime() > SHARED_LIMITS.days * DAY_MS) {
          errors.startsAt = 'Read the invite again, or enter the date by hand.';
          break;
        }
        if (e > now) occurrences.push({ startsAt: s, endsAt: e });
      }
      if (!errors.startsAt && occurrences.length === 0) errors.startsAt = 'This event has already happened.';
    }
  } else {
    const s = localTime(input.startsAt);
    const e = localTime(input.endsAt);
    if (!s) errors.startsAt = 'Enter a start date and time.';
    if (!e) errors.endsAt = 'Enter an end date and time.';
    if (s && e && !(e > s)) errors.endsAt = 'Choose an end time after the start time.';
    else if (s && e && e.getTime() - s.getTime() > SHARED_LIMITS.days * DAY_MS) errors.endsAt = `An event can last up to ${SHARED_LIMITS.days} days.`;
    else if (e && e <= now) errors.endsAt = 'This event has already happened.';
    if (s && e && !errors.startsAt && !errors.endsAt) occurrences = [{ startsAt: s, endsAt: e }];
  }

  // Optional; before the (first) event ends. A deadline that has passed is fine: the event still happens.
  let signupDeadline: Date | null = null;
  if (clean(input.signupDeadline)) {
    signupDeadline = localTime(input.signupDeadline);
    if (!signupDeadline) errors.signupDeadline = 'Enter the date and time sign-ups close, or leave it empty.';
    else if (occurrences[0] && signupDeadline >= occurrences[0].endsAt) errors.signupDeadline = 'Sign-ups need to close before the event ends.';
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  const uid = typeof input.uid === 'string' && input.uid.length <= 500 ? input.uid : null;
  return {
    ok: true,
    value: {
      source, title, category, location: location || null, url, postedBy, description: description || null, occurrences,
      signupDeadline, uid,
    },
  };
}

/** The same event shared twice gets the same id, so it's skipped the second time. */
export function shareId(value: Pick<ShareReady, 'uid' | 'title'>, startsAt: Date): string {
  const basis = value.uid ? `uid|${value.uid}` : `title|${value.title.toLowerCase()}`;
  return `share-${crypto.createHash('sha256').update(`${basis}|${startsAt.toISOString()}`).digest('hex').slice(0, 24)}`;
}

export type ShareSaved =
  | { ok: true; created: number[]; skipped: number[] }
  | { ok: false; reason: 'limit'; retryAt: Date };

/** Saves the checked event (one row per date) for `viewer`, inside the daily limit. */
export async function saveShare(
  db: Db,
  viewer: Pick<User, 'id'>,
  value: ShareReady,
  { now }: { now: Date },
): Promise<ShareSaved> {
  return db.transaction(async (tx): Promise<ShareSaved> => {
    await tx.query("select pg_advisory_xact_lock(hashtext('events:share'), $1)", [viewer.id]);
    const recent = await tx.query<{ created_at: Date | string }>(
      'select created_at from events where shared_by = $1 and created_at > $2 order by created_at',
      [viewer.id, new Date(now.getTime() - DAY_MS)],
    );
    const created: number[] = [];
    const skipped: number[] = [];
    const pending = [];
    for (const o of value.occurrences) {
      const id = shareId(value, o.startsAt);
      const [existing] = await tx.query<{ id: number }>('select id from events where source = $1 and external_id = $2', [value.source, id]);
      if (existing) skipped.push(existing.id);
      else pending.push({ o, id });
    }
    if (recent.length + pending.length > SHARE_LIMITS.perDay) {
      // Approximate: when the oldest share in the window turns a day old.
      const oldest = recent[0] ? new Date(recent[0].created_at) : now;
      return { ok: false, reason: 'limit', retryAt: new Date(oldest.getTime() + DAY_MS) };
    }
    for (const { o, id } of pending) {
      const [row] = await tx.query<{ id: number }>(
        `insert into events (source, external_id, external_url, title, description, category, location, starts_at, ends_at,
                             status, posted_by, shared_by, last_imported_at, created_at, signup_deadline)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'scheduled', $10, $11, $12, $12, $13)
         on conflict (source, external_id) do nothing
         returning id`,
        [value.source, id, value.url, value.title, value.description, value.category, value.location, o.startsAt, o.endsAt,
          value.postedBy, viewer.id, now, value.signupDeadline],
      );
      if (row) created.push(row.id);
    }
    return { ok: true, created, skipped };
  });
}
