// Capacity, waitlist and permission rules for the Events module.
//
// Pure functions, no database code. The server action loads the event row
// (with `select ... for update`) and its sign-ups inside one transaction,
// asks these functions what to do, applies the answer, and commits. Keeping
// the decisions here means they can be tested without a database; the
// transaction is what makes them safe under concurrency.

/** @typedef {'going' | 'waitlist'} SignupStatus */
/** @typedef {'student' | 'group_leader' | 'admin'} Role */

/**
 * @typedef {{
 *   id: number,
 *   userId: number,
 *   status: SignupStatus,
 *   createdAt: Date,
 * }} Signup
 */

/**
 * The fields of an event these rules need.
 * @typedef {{
 *   capacity: number | null,
 *   status: 'scheduled' | 'cancelled',
 *   startsAt: Date,
 *   createdBy: number | null,
 * }} EventState
 */

/** @typedef {{ id: number, role: Role }} Viewer */

/**
 * Why an action isn't allowed. Map to text with `MESSAGES`.
 * @typedef {'cancelled' | 'started' | 'not_signed_up' | 'below_going'} Reason
 */

/**
 * Friendly text for each `Reason`, following
 * design-system/voice-and-writing.md (say what happened and what to do).
 */
export const MESSAGES = Object.freeze({
  cancelled: 'This event was cancelled, so sign-ups are closed.',
  started: 'This event has already started, so sign-ups are closed.',
  not_signed_up: "You're not signed up for this event.",
  below_going: 'Set a capacity at least as large as the number of people already going.',
});

/**
 * Sign-ups and changes are only allowed on scheduled events that haven't
 * started yet.
 * @param {EventState} event
 * @param {Date} now
 * @returns {{ ok: true } | { ok: false, reason: 'cancelled' | 'started' }}
 */
export function isEventOpen(event, now) {
  if (event.status === 'cancelled') return { ok: false, reason: 'cancelled' };
  if (event.startsAt.getTime() <= now.getTime()) return { ok: false, reason: 'started' };
  return { ok: true };
}

/**
 * @param {Signup[]} signups
 * @returns {number}
 */
export function countGoing(signups) {
  return signups.filter((s) => s.status === 'going').length;
}

/**
 * Waitlist, first come first served (ties broken by id).
 * @param {Signup[]} signups
 * @returns {Signup[]}
 */
export function waitlistInOrder(signups) {
  return signups
    .filter((s) => s.status === 'waitlist')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
}

/**
 * 1-based waitlist position, or null if the user isn't on the waitlist.
 * @param {Signup[]} signups
 * @param {number} userId
 * @returns {number | null}
 */
export function waitlistPosition(signups, userId) {
  const i = waitlistInOrder(signups).findIndex((s) => s.userId === userId);
  return i === -1 ? null : i + 1;
}

/**
 * Spots left, or null when there's no limit.
 * @param {{ capacity: number | null }} event
 * @param {Signup[]} signups
 * @returns {number | null}
 */
export function spotsLeft(event, signups) {
  if (event.capacity === null) return null;
  return Math.max(0, event.capacity - countGoing(signups));
}

/**
 * Counts shown to everyone on the event page.
 * @param {{ capacity: number | null }} event
 * @param {Signup[]} signups
 * @returns {{ going: number, waitlist: number, capacity: number | null, spotsLeft: number | null }}
 */
export function summarize(event, signups) {
  return {
    going: countGoing(signups),
    waitlist: signups.filter((s) => s.status === 'waitlist').length,
    capacity: event.capacity,
    spotsLeft: spotsLeft(event, signups),
  };
}

/**
 * Waitlisted users to move to 'going' so the free spots are filled, oldest
 * first. Never promotes past capacity. Used after a leave, a capacity
 * increase, or an account deletion.
 * @param {{ capacity: number | null }} event
 * @param {Signup[]} signups
 * @returns {number[]} user ids, in promotion order
 */
export function promotions(event, signups) {
  const waitlist = waitlistInOrder(signups);
  const free = event.capacity === null ? waitlist.length : spotsLeft(event, signups) ?? 0;
  return waitlist.slice(0, free).map((s) => s.userId);
}

/**
 * What happens when a student clicks "Sign up".
 * - 'insert': add a row with that status.
 * - 'none': they already have a row; nothing changes.
 * - 'reject': event is cancelled or has started.
 * @param {EventState} event
 * @param {Signup[]} signups all current sign-ups for the event
 * @param {number} userId
 * @param {Date} now
 * @returns {{ action: 'insert', status: SignupStatus }
 *   | { action: 'none', status: SignupStatus }
 *   | { action: 'reject', reason: 'cancelled' | 'started' }}
 */
export function decideSignup(event, signups, userId, now) {
  const open = isEventOpen(event, now);
  if (!open.ok) return { action: 'reject', reason: open.reason };

  const existing = signups.find((s) => s.userId === userId);
  if (existing) return { action: 'none', status: existing.status };

  // A new sign-up never jumps the waitlist: if anyone is waiting, join the end.
  const hasRoom = event.capacity === null || countGoing(signups) < event.capacity;
  const queueEmpty = !signups.some((s) => s.status === 'waitlist');
  return { action: 'insert', status: hasRoom && queueEmpty ? 'going' : 'waitlist' };
}

/**
 * What happens when a student clicks "Leave" (or "Leave waitlist").
 * Deletes their row; if they were going, the oldest waitlisted student is
 * promoted in the same transaction.
 * @param {EventState} event
 * @param {Signup[]} signups
 * @param {number} userId
 * @param {Date} now
 * @returns {{ action: 'delete', signupId: number, promote: number[] }
 *   | { action: 'reject', reason: 'cancelled' | 'started' | 'not_signed_up' }}
 */
export function decideLeave(event, signups, userId, now) {
  const open = isEventOpen(event, now);
  if (!open.ok) return { action: 'reject', reason: open.reason };

  const existing = signups.find((s) => s.userId === userId);
  if (!existing) return { action: 'reject', reason: 'not_signed_up' };

  const remaining = signups.filter((s) => s.id !== existing.id);
  return { action: 'delete', signupId: existing.id, promote: promotions(event, remaining) };
}

/**
 * What happens when the organizer or an admin changes capacity.
 * Raising it (or removing the limit) promotes from the waitlist. Lowering it
 * below the number already going is rejected.
 * @param {EventState} event
 * @param {Signup[]} signups
 * @param {number | null} newCapacity
 * @returns {{ ok: true, promote: number[] } | { ok: false, reason: 'below_going', going: number }}
 */
export function decideCapacityChange(event, signups, newCapacity) {
  const going = countGoing(signups);
  if (newCapacity !== null && newCapacity < going) {
    return { ok: false, reason: 'below_going', going };
  }
  return { ok: true, promote: promotions({ capacity: newCapacity }, signups) };
}

/**
 * When an account is deleted its sign-ups cascade away. For each affected
 * event, call this with the sign-ups that remain to get who to promote.
 * Only open events promote, so nobody is moved into a past or cancelled event.
 * @param {EventState} event
 * @param {Signup[]} remaining
 * @param {Date} now
 * @returns {number[]}
 */
export function promotionsAfterAccountDeletion(event, remaining, now) {
  return isEventOpen(event, now).ok ? promotions(event, remaining) : [];
}

// --- Permissions -----------------------------------------------------------
// Always checked on the server; hiding buttons is only a convenience.

/**
 * Only group leaders and admins create events.
 * @param {Viewer | null} viewer
 * @returns {boolean}
 */
export function canCreateEvent(viewer) {
  return viewer?.role === 'group_leader' || viewer?.role === 'admin';
}

/**
 * Edit or cancel: a leader manages their own events, an admin manages any.
 * An event whose organizer deleted their account (createdBy null) is
 * admin-only.
 * @param {Viewer | null} viewer
 * @param {{ createdBy: number | null }} event
 * @returns {boolean}
 */
export function canManageEvent(viewer, event) {
  if (!viewer) return false;
  if (viewer.role === 'admin') return true;
  return viewer.role === 'group_leader' && event.createdBy !== null && event.createdBy === viewer.id;
}

/**
 * Attendee names are visible to the organizer and to admins (moderation).
 * Everyone else sees counts only. Unlike `canManageEvent`, this doesn't
 * require the organizer to still be a group leader.
 * @param {Viewer | null} viewer
 * @param {{ createdBy: number | null }} event
 * @returns {boolean}
 */
export function canSeeAttendees(viewer, event) {
  if (!viewer) return false;
  return viewer.role === 'admin' || (event.createdBy !== null && event.createdBy === viewer.id);
}
