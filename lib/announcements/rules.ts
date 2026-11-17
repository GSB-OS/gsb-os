// Rules for the Announcements module: who can post, edit and delete, what an
// announcement may contain, and the daily posting limit. Pure functions with
// no database code, so they're tested on their own. The mutations in
// mutations.ts load what these need, ask, and then write.
//
// Permissions are always checked on the server. Hiding a button is only a
// convenience.

import type { Role } from './foundation.ts';

export type Viewer = { id: number; role: Role } | null;

export const LIMITS = Object.freeze({
  titleMax: 120,
  bodyMax: 5000,
  /** Announcements one author can post in any rolling 24 hours (COST-CONTROLS.md). */
  perDay: 10,
  /** Announcements per page of the feed (COST-CONTROLS.md: 50 items per page). */
  pageSize: 50,
  /** Pages the feed goes back. 20 pages of 50 is the latest 1,000. */
  maxPage: 20,
});

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Text for every reason a change is refused, per design-system/voice-and-writing.md. */
export const REFUSALS = Object.freeze({
  not_signed_in: 'Sign in to post announcements.',
  cannot_post: 'Only group leaders and admins can post announcements.',
  cannot_post_for_group: "You can't post for that group. Choose one of your groups.",
  cannot_manage: 'Only the person who posted this announcement or an admin can change it.',
  not_found: "We couldn't find that announcement. It may have been deleted.",
  group_not_found: "We couldn't find that group. It may have been removed.",
});
export type Refusal = keyof typeof REFUSALS;

// --- Permissions --------------------------------------------------------------

/** Group leaders and admins post announcements. Students follow groups. */
export function canPost(viewer: Viewer): boolean {
  return viewer?.role === 'group_leader' || viewer?.role === 'admin';
}

/**
 * Whether the viewer may post for this group. The one place this is decided:
 * the new-announcement page, the form's group list and the server action all
 * ask here.
 *
 * For now any group leader may post for any group, because the foundation
 * doesn't yet record who leads which group. When the group_leaders table lands
 * (db/migrations/foundation/004_group_leaders.sql, open in fix/events-audit),
 * switch this to allow admins for any group and group leaders only for the
 * groups they lead. Callers already pass the group id, so only this function changes
 * (plus loading the viewer's groups into `viewer`).
 */
export function canPostFor(viewer: Viewer, groupId: number): boolean {
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return false;
  return canPost(viewer);
}

/**
 * The author or an admin can edit and delete. An announcement whose author
 * deleted their account (authorId null) is admin-only.
 */
export function canManageAnnouncement(viewer: Viewer, announcement: { authorId: number | null }): boolean {
  if (!viewer) return false;
  if (viewer.role === 'admin') return true;
  return announcement.authorId !== null && announcement.authorId === viewer.id;
}

// --- Daily posting limit ------------------------------------------------------

/**
 * Why this author can't post right now, or null if they can.
 * `recent` is what countRecentPosts() returns, which is how many announcements
 * they posted in the last 24 hours and when the oldest of those was posted.
 */
export function postingLimitProblem(
  recent: { count: number; oldest: Date | null },
  now: Date,
  formatWhen: (instant: Date) => string,
): string | null {
  if (recent.count < LIMITS.perDay) return null;
  const base = `You've posted ${LIMITS.perDay} announcements in the last 24 hours, the most we allow.`;
  if (!recent.oldest) return `${base} Try again tomorrow.`;
  const retryAt = new Date(Math.max(recent.oldest.getTime() + DAY_MS, now.getTime()));
  return `${base} Try again after ${formatWhen(retryAt)}.`;
}

// --- Validation ---------------------------------------------------------------

export type AnnouncementInput = { title?: unknown; body?: unknown; pinned?: unknown };
export type AnnouncementValue = { title: string; body: string; pinned: boolean };
export type FieldErrors = Partial<Record<'groupId' | 'title' | 'body', string>>;

// Same phone pattern as lib/marketplace/validation.js. GSB OS stores no phone
// numbers (CLAUDE.md, hard rule 1). Students contact each other by Stanford
// email.
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;

/** Trim, and count Windows line endings as one character, as the student sees them. */
function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}

/** A checkbox from FormData: "on" when ticked, missing when not. */
export function parseChecked(value: unknown): boolean {
  return value === 'on' || value === 'true' || value === true;
}

/** Title, body and pinned from the form, or a message for each field to fix. */
export function validateAnnouncement(
  input: AnnouncementInput,
): { ok: true; value: AnnouncementValue } | { ok: false; errors: FieldErrors } {
  const title = clean(input.title);
  const body = clean(input.body);
  const errors: FieldErrors = {};

  if (!title) errors.title = 'Enter a title.';
  else if (title.length > LIMITS.titleMax) errors.title = `Keep the title to ${LIMITS.titleMax} characters or fewer.`;
  else if (PHONE.test(title)) errors.title = 'Remove the phone number. Students can reach you by Stanford email.';

  if (!body) errors.body = 'Write the announcement.';
  else if (body.length > LIMITS.bodyMax) {
    errors.body = `Keep it to ${LIMITS.bodyMax.toLocaleString('en-US')} characters or fewer. It's ${body.length.toLocaleString('en-US')} now.`;
  } else if (PHONE.test(body)) errors.body = 'Remove the phone number. Students can reach you by Stanford email.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { title, body, pinned: parseChecked(input.pinned) } };
}

/** A positive whole number from a URL or form, or null. */
export function parseId(value: unknown): number | null {
  const s = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
  if (!/^[1-9]\d{0,9}$/.test(s)) return null;
  const n = Number(s);
  return n <= 2147483647 ? n : null;
}

/** ?page= as a page number from 1 to LIMITS.maxPage. Anything else is page 1. */
export function parsePage(value: unknown): number {
  const n = parseId(value);
  return n === null ? 1 : Math.min(n, LIMITS.maxPage);
}
