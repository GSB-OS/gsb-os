// Everything that changes Events data: sign up, leave, create, edit, cancel.
//
// Each function takes the database and the viewer explicitly, so the server
// actions in actions.ts stay thin and the tests can run these against PGlite.
// Rules come from signups.js and validation.js; this file applies them.
//
// Sign-up, leave and edit each run in one transaction that first locks the
// event row (select ... for update). Two students racing for the last spot
// are then handled one after the other, so capacity can never be exceeded.

import {
  canCreateEvent,
  canManageEvent,
  decideCapacityChange,
  decideLeave,
  decideSignup,
  isEventOpen,
  MESSAGES,
  promotionsAfterAccountDeletion,
} from './signups.js';
import { validateEvent, type EventInput } from './validation.js';
import { getGroup, leadsGroup, type Db, type User } from './foundation.ts';
import { isImported } from './sources.js';
import {
  ACTION_LIMITS,
  checkCreateLimit,
  checkSignupLimit,
  lockCreateLimit,
  lockSignupLimit,
  recordSignupAction,
} from './limits.ts';

export type Viewer = Pick<User, 'id' | 'role'> | null;

/** Text for every reason a change is refused, per voice-and-writing.md. */
export const REFUSALS = Object.freeze({
  ...MESSAGES,
  not_signed_in: 'Sign in to sign up for events.',
  not_found: "We couldn't find that event. It may have been removed.",
  cannot_create: 'Only group leaders and admins can create events.',
  cannot_manage: 'Only the organizer or an admin can change this event.',
  edit_cancelled: "This event was cancelled, so it can't be changed.",
  edit_started: "This event has already started, so it can't be changed.",
  cannot_remove: 'Only admins can remove events.',
  create_limit: `You can create up to ${ACTION_LIMITS.createPerDay} events a day.`,
  signup_limit: `You can sign up for or leave events up to ${ACTION_LIMITS.signupActionsPerHour} times an hour.`,
  imported: 'This event comes from a Stanford calendar. Sign up, and see any changes, on its own site.',
});
export type Refusal = keyof typeof REFUSALS;

type Locked = {
  id: number;
  capacity: number | null;
  status: 'scheduled' | 'cancelled';
  startsAt: Date;
  createdBy: number | null;
  /** The host group, if any. */
  groupId: number | null;
  /** 'gsb_os', or the site an imported event comes from. */
  source: string;
};
type SignupRow = { id: number; userId: number; status: 'going' | 'waitlist'; createdAt: Date };

/** Locks the event row for the rest of the transaction. Null if it doesn't exist. */
async function lockEvent(tx: Db, eventId: number): Promise<Locked | null> {
  const rows = await tx.query<{
    id: number; capacity: number | null; status: Locked['status']; starts_at: Date | string; created_by: number | null;
    group_id: number | null; source: string;
  }>('select id, capacity, status, starts_at, created_by, group_id, source from events where id = $1 for update', [eventId]);
  const r = rows[0];
  return r
    ? {
        id: r.id, capacity: r.capacity, status: r.status, startsAt: new Date(r.starts_at), createdBy: r.created_by,
        groupId: r.group_id, source: r.source,
      }
    : null;
}

async function loadSignups(tx: Db, eventId: number): Promise<SignupRow[]> {
  const rows = await tx.query<{ id: number; user_id: number; status: SignupRow['status']; created_at: Date | string }>(
    'select id, user_id, status, created_at from event_signups where event_id = $1',
    [eventId],
  );
  return rows.map((r) => ({ id: r.id, userId: r.user_id, status: r.status, createdAt: new Date(r.created_at) }));
}

async function promoteUsers(tx: Db, eventId: number, userIds: number[]): Promise<void> {
  if (userIds.length === 0) return;
  await tx.query(
    "update event_signups set status = 'going' where event_id = $1 and user_id = any($2) and status = 'waitlist'",
    [eventId, userIds],
  );
}

/** True when the id from a URL or form is a positive whole number. */
export function parseEventId(value: unknown): number | null {
  const s = typeof value === 'string' ? value : '';
  if (!/^[1-9]\d{0,9}$/.test(s)) return null;
  const n = Number(s);
  return n <= 2147483647 ? n : null;
}

// --- Sign up and leave ------------------------------------------------------

export type SignUpResult =
  | { ok: true; status: 'going' | 'waitlist'; alreadySignedUp: boolean }
  | { ok: false; reason: 'not_signed_in' | 'not_found' | 'cancelled' | 'started' | 'imported' }
  | { ok: false; reason: 'signup_limit'; retryAt: Date };

/**
 * "Sign up" / "Join waitlist": going if there's room, otherwise the end of the
 * waitlist. Counts toward ACTION_LIMITS.signupActionsPerHour (limits.ts) only
 * when it adds a sign-up.
 */
export async function signUp(db: Db, viewer: Viewer, eventId: number, { now }: { now: Date }): Promise<SignUpResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  return db.transaction(async (tx): Promise<SignUpResult> => {
    await lockSignupLimit(tx, viewer.id);
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, reason: 'not_found' } as const;
    if (isImported(event.source)) return { ok: false, reason: 'imported' } as const;
    const decision = decideSignup(event, await loadSignups(tx, eventId), viewer.id, now);
    if (decision.action === 'reject') return { ok: false, reason: decision.reason } as const;
    if (decision.action === 'none') return { ok: true, status: decision.status, alreadySignedUp: true } as const;
    const limit = await checkSignupLimit(tx, viewer.id, { now });
    if (!limit.ok) return { ok: false, reason: 'signup_limit', retryAt: limit.retryAt } as const;
    await recordSignupAction(tx, viewer.id, 'sign_up', { now });
    await tx.query(
      `insert into event_signups (event_id, user_id, status, created_at) values ($1, $2, $3, $4)
       on conflict (event_id, user_id) do nothing`,
      [eventId, viewer.id, decision.status, now],
    );
    return { ok: true, status: decision.status, alreadySignedUp: false } as const;
  });
}

export type LeaveResult =
  | { ok: true; promoted: number[] }
  | { ok: false; reason: 'not_signed_in' | 'not_found' | 'cancelled' | 'started' | 'not_signed_up' | 'imported' }
  | { ok: false; reason: 'signup_limit'; retryAt: Date };

/**
 * "Leave event" / "Leave waitlist". A freed spot goes to the oldest
 * waitlisted student. Counts toward ACTION_LIMITS.signupActionsPerHour.
 */
export async function leave(db: Db, viewer: Viewer, eventId: number, { now }: { now: Date }): Promise<LeaveResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  return db.transaction(async (tx): Promise<LeaveResult> => {
    await lockSignupLimit(tx, viewer.id);
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, reason: 'not_found' } as const;
    if (isImported(event.source)) return { ok: false, reason: 'imported' } as const;
    const decision = decideLeave(event, await loadSignups(tx, eventId), viewer.id, now);
    if (decision.action === 'reject') return { ok: false, reason: decision.reason } as const;
    const limit = await checkSignupLimit(tx, viewer.id, { now });
    if (!limit.ok) return { ok: false, reason: 'signup_limit', retryAt: limit.retryAt } as const;
    await recordSignupAction(tx, viewer.id, 'leave', { now });
    await tx.query('delete from event_signups where id = $1', [decision.signupId]);
    await promoteUsers(tx, eventId, decision.promote);
    return { ok: true, promoted: decision.promote } as const;
  });
}

// --- Create, edit and cancel ------------------------------------------------

/** The event form's fields, as strings from FormData. */
export type EventFormInput = EventInput & { groupId?: unknown };
export type FieldErrors = Partial<Record<keyof EventFormInput, string>>;

export type SaveResult =
  | { ok: true; id: number; promoted: number[] }
  | { ok: false; refusal: Refusal; retryAt?: Date }
  | { ok: false; errors: FieldErrors };

/** Field errors for the "Host group" field. */
export const GROUP_ERRORS = Object.freeze({
  missing: 'Choose a group from the list, or none.',
  not_leader: 'Choose a group you lead, or none.',
});

/**
 * Optional host group: empty means none. Otherwise it has to exist, and a
 * group leader has to lead it (group_leaders, issue #56). Admins can choose
 * any group. On edit, keeping the event's current group is allowed even if
 * the leader doesn't lead it (an admin may have set it), so saving other
 * changes never drops the host.
 */
async function parseGroup(
  db: Db,
  viewer: NonNullable<Viewer>,
  value: unknown,
  currentGroupId: number | null,
): Promise<{ ok: true; id: number | null } | { ok: false; error: string }> {
  if (value === undefined || value === null || value === '') return { ok: true, id: null };
  const id = parseEventId(value);
  if (id === null || !(await getGroup(db, id))) return { ok: false, error: GROUP_ERRORS.missing };
  if (viewer.role === 'admin' || id === currentGroupId || (await leadsGroup(db, viewer.id, id))) return { ok: true, id };
  return { ok: false, error: GROUP_ERRORS.not_leader };
}

async function validateForm(
  db: Db,
  viewer: NonNullable<Viewer>,
  input: EventFormInput,
  now: Date,
  currentGroupId: number | null = null,
) {
  const validation = validateEvent(input, { now });
  const group = await parseGroup(db, viewer, input.groupId, currentGroupId);
  const errors: FieldErrors = validation.ok ? {} : { ...validation.errors };
  if (!group.ok) errors.groupId = group.error;
  if (!validation.ok || !group.ok) return { ok: false as const, errors };
  return { ok: true as const, value: validation.value, groupId: group.id };
}

/**
 * Leaders and admins only. The viewer becomes the organizer. Leaders post
 * only for groups they lead. At most ACTION_LIMITS.createPerDay per user in
 * any 24 hours (limits.ts); past that, refused with `retryAt`.
 */
export async function createEvent(
  db: Db,
  viewer: Viewer,
  input: EventFormInput,
  { now }: { now: Date },
): Promise<SaveResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  if (!canCreateEvent(viewer)) return { ok: false, refusal: 'cannot_create' };
  const form = await validateForm(db, viewer, input, now);
  if (!form.ok) return { ok: false, errors: form.errors };
  const v = form.value;
  return db.transaction(async (tx): Promise<SaveResult> => {
    await lockCreateLimit(tx, viewer.id);
    const limit = await checkCreateLimit(tx, viewer.id, { now });
    if (!limit.ok) return { ok: false, refusal: 'create_limit', retryAt: limit.retryAt };
    const [{ id }] = await tx.query<{ id: number }>(
      `insert into events (title, description, category, group_id, created_by, location, starts_at, ends_at, capacity, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [v.title, v.description, v.category, form.groupId, viewer.id, v.location, v.startsAt, v.endsAt, v.capacity, now],
    );
    return { ok: true, id, promoted: [] };
  });
}

/**
 * The organizer (if still a leader) or an admin. A leader can move the event
 * only to a group they lead, or keep its current one. Raising capacity, or
 * removing the limit, promotes from the waitlist; lowering it below the
 * number going is refused on the capacity field.
 */
export async function updateEvent(
  db: Db,
  viewer: Viewer,
  eventId: number,
  input: EventFormInput,
  { now }: { now: Date },
): Promise<SaveResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  return db.transaction(async (tx): Promise<SaveResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, refusal: 'not_found' };
    if (isImported(event.source)) return { ok: false, refusal: 'imported' };
    if (!canManageEvent(viewer, event)) return { ok: false, refusal: 'cannot_manage' };
    const open = isEventOpen(event, now);
    if (!open.ok) return { ok: false, refusal: open.reason === 'cancelled' ? 'edit_cancelled' : 'edit_started' };

    const form = await validateForm(tx, viewer, input, now, event.groupId);
    if (!form.ok) return { ok: false, errors: form.errors };
    const v = form.value;
    const change = decideCapacityChange(event, await loadSignups(tx, eventId), v.capacity);
    if (!change.ok) return { ok: false, errors: { capacity: MESSAGES.below_going } };

    await tx.query(
      `update events set title = $2, description = $3, category = $4, group_id = $5, location = $6,
              starts_at = $7, ends_at = $8, capacity = $9, updated_at = now()
        where id = $1`,
      [eventId, v.title, v.description, v.category, form.groupId, v.location, v.startsAt, v.endsAt, v.capacity],
    );
    await promoteUsers(tx, eventId, change.promote);
    return { ok: true, id: eventId, promoted: change.promote };
  });
}

export type CancelResult = { ok: true } | { ok: false; refusal: Refusal };

/**
 * Cancels an event that hasn't started. Sign-ups are kept, so students see it
 * as cancelled instead of it disappearing.
 */
export async function cancelEvent(
  db: Db,
  viewer: Viewer,
  eventId: number,
  { now }: { now: Date },
): Promise<CancelResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  return db.transaction(async (tx): Promise<CancelResult> => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { ok: false, refusal: 'not_found' };
    if (isImported(event.source)) return { ok: false, refusal: 'imported' };
    if (!canManageEvent(viewer, event)) return { ok: false, refusal: 'cannot_manage' };
    const open = isEventOpen(event, now);
    if (!open.ok) return { ok: false, refusal: open.reason === 'cancelled' ? 'edit_cancelled' : 'edit_started' };
    await tx.query("update events set status = 'cancelled', updated_at = now() where id = $1", [eventId]);
    return { ok: true };
  });
}

// --- Admin: remove ------------------------------------------------------------

/** Only admins remove events; organizers cancel them instead. */
export function canRemoveEvent(viewer: Viewer): boolean {
  return viewer?.role === 'admin';
}

export type RemoveResult = { ok: true; title: string } | { ok: false; refusal: Refusal };

/**
 * Admins only: deletes an event and its sign-ups for good, for moderation
 * (spam, a duplicate, something against the rules). Separate from cancelling,
 * which keeps the event visible as cancelled. Also what the foundation's
 * admin page calls to remove an event.
 */
export async function removeEvent(db: Db, viewer: Viewer, eventId: number): Promise<RemoveResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  if (!canRemoveEvent(viewer)) return { ok: false, refusal: 'cannot_remove' };
  const rows = await db.query<{ title: string }>('delete from events where id = $1 returning title', [eventId]);
  return rows[0] ? { ok: true, title: rows[0].title } : { ok: false, refusal: 'not_found' };
}

// --- Account deletion ---------------------------------------------------------

/**
 * Call this inside the transaction that deletes a user, before the delete.
 * It removes their sign-ups and, for each open event where they were going,
 * promotes the next waitlisted students into the freed spot, as the plan
 * requires. (The database cascade alone would remove the sign-ups but leave
 * the spots empty.) Events they organized are kept; the foreign key sets
 * `created_by` to null when the user row goes.
 *
 * Takes the transaction, not the database, so it never commits on its own:
 * if the account deletion fails, nothing here happens either.
 *
 * @returns event id → user ids promoted there
 */
export async function releaseAccountSignups(
  tx: Db,
  userId: number,
  { now }: { now: Date },
): Promise<Map<number, number[]>> {
  const promoted = new Map<number, number[]>();
  const going = await tx.query<{ event_id: number }>(
    "select event_id from event_signups where user_id = $1 and status = 'going' order by event_id",
    [userId],
  );
  // Locked in id order, the same order everywhere, so two deletions can't deadlock.
  for (const { event_id: eventId } of going) {
    const event = await lockEvent(tx, eventId);
    if (!event) continue;
    await tx.query('delete from event_signups where event_id = $1 and user_id = $2', [eventId, userId]);
    const promote = promotionsAfterAccountDeletion(event, await loadSignups(tx, eventId), now);
    await promoteUsers(tx, eventId, promote);
    if (promote.length) promoted.set(eventId, promote);
  }
  await tx.query('delete from event_signups where user_id = $1', [userId]);
  return promoted;
}
