// Announcements rules with no database: who can post, edit and delete, and
// what a valid announcement is. Copy follows design-system/voice-and-writing.md.

export const TITLE_MAX = 120;
export const BODY_MAX = 4000;

/** Announcements one person can post in any 24 hours (cost control). */
export const POSTS_PER_DAY = 10;

/** Announcements per page of the feed and of a group page (cost control). */
export const PAGE_SIZE = 20;

export const MESSAGES = Object.freeze({
  groupMissing: 'Choose the group this is from.',
  groupUnknown: "That group doesn't exist. Choose another.",
  titleMissing: 'Enter a title.',
  titleTooLong: `Use ${TITLE_MAX} characters or fewer.`,
  bodyMissing: 'Write the announcement.',
  bodyTooLong: `Use ${BODY_MAX.toLocaleString('en-US')} characters or fewer.`,
});

export const REFUSALS = Object.freeze({
  cannot_post: 'Only group leaders and admins can post announcements.',
  cannot_edit: 'Only the person who posted this, or an admin, can change it.',
  not_found: "This announcement doesn't exist anymore.",
  post_limit: `You can post up to ${POSTS_PER_DAY} announcements a day.`,
});

/** Group leaders and admins post. */
/** @param {{ role: string } | null | undefined} user */
export const canPost = (user) => !!user && (user.role === 'group_leader' || user.role === 'admin');

/** The author (if still a leader or admin) or any admin edits and deletes. */
/**
 * @param {{ id: number; role: string } | null | undefined} user
 * @param {{ authorId: number | null }} announcement
 */
export const canEdit = (user, announcement) =>
  !!user && (user.role === 'admin' || (canPost(user) && announcement.authorId === user.id));

/** @param {unknown} v */
const clean = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Checks the form. Returns the cleaned values, or field errors.
 * `groupIds` is the set of groups that exist.
 *
 * @param {{ groupId?: unknown; title?: unknown; body?: unknown }} input
 * @param {Set<number>} groupIds
 * @returns {{ ok: true; value: { groupId: number; title: string; body: string } }
 *   | { ok: false; errors: Partial<Record<'groupId' | 'title' | 'body', string>> }}
 */
export function validateAnnouncement(input, groupIds) {
  const title = clean(input.title).replace(/\s+/g, ' ');
  // Keep line breaks in the body; trim only the ends.
  const body = clean(input.body).replace(/\r\n/g, '\n');
  const groupId = Number.parseInt(clean(input.groupId), 10);
  /** @type {Partial<Record<'groupId' | 'title' | 'body', string>>} */
  const errors = {};
  if (!clean(input.groupId)) errors.groupId = MESSAGES.groupMissing;
  else if (!Number.isInteger(groupId) || !groupIds.has(groupId)) errors.groupId = MESSAGES.groupUnknown;
  if (!title) errors.title = MESSAGES.titleMissing;
  else if (title.length > TITLE_MAX) errors.title = MESSAGES.titleTooLong;
  if (!body) errors.body = MESSAGES.bodyMissing;
  else if (body.length > BODY_MAX) errors.body = MESSAGES.bodyTooLong;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { groupId, title, body } };
}

/** A positive integer id from a form field or URL segment, or null. */
/** @param {unknown} v @returns {number | null} */
export function parseId(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^[1-9]\d{0,9}$/.test(s) ? Number(s) : null;
}
