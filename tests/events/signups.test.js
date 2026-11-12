import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  isEventOpen,
  countGoing,
  waitlistInOrder,
  waitlistPosition,
  spotsLeft,
  summarize,
  promotions,
  decideSignup,
  decideLeave,
  decideCapacityChange,
  promotionsAfterAccountDeletion,
  canCreateEvent,
  canManageEvent,
  canSeeAttendees,
  MESSAGES,
} from '../../lib/events/signups.js';

const now = new Date('2026-11-09T20:00:00Z');
const future = new Date('2026-11-12T02:00:00Z');
const past = new Date('2026-11-08T02:00:00Z');

/** @param {Partial<import('../../lib/events/signups.js').EventState>} o */
const event = (o = {}) => ({ capacity: 2, status: 'scheduled', startsAt: future, createdBy: 100, ...o });

let nextId = 1;
/**
 * @param {number} userId
 * @param {'going' | 'waitlist'} status
 * @param {number} minute when they signed up
 */
const signup = (userId, status, minute) => ({
  id: nextId++,
  userId,
  status,
  createdAt: new Date(Date.UTC(2026, 10, 1, 12, minute)),
});

/**
 * Apply decisions to an in-memory list, the way the server action applies
 * them to the database, and check capacity is never exceeded.
 */
function applyLeave(ev, list, userId) {
  const d = decideLeave(ev, list, userId, now);
  assert.equal(d.action, 'delete');
  if (d.action !== 'delete') return list;
  const next = list
    .filter((s) => s.id !== d.signupId)
    .map((s) => (d.promote.includes(s.userId) ? { ...s, status: 'going' } : s));
  if (ev.capacity !== null) assert.ok(countGoing(next) <= ev.capacity);
  return next;
}

describe('isEventOpen', () => {
  test('scheduled future event is open', () => {
    assert.deepEqual(isEventOpen(event(), now), { ok: true });
  });
  test('cancelled or started events are closed', () => {
    assert.deepEqual(isEventOpen(event({ status: 'cancelled' }), now), { ok: false, reason: 'cancelled' });
    assert.deepEqual(isEventOpen(event({ startsAt: past }), now), { ok: false, reason: 'started' });
    assert.deepEqual(isEventOpen(event({ startsAt: now }), now), { ok: false, reason: 'started' });
  });
});

describe('decideSignup', () => {
  test('room left → going', () => {
    assert.deepEqual(decideSignup(event(), [signup(1, 'going', 0)], 2, now), {
      action: 'insert',
      status: 'going',
    });
  });

  test('full → waitlist', () => {
    const list = [signup(1, 'going', 0), signup(2, 'going', 1)];
    assert.deepEqual(decideSignup(event(), list, 3, now), { action: 'insert', status: 'waitlist' });
  });

  test('no limit → always going', () => {
    const list = Array.from({ length: 500 }, (_, i) => signup(i + 1, 'going', i));
    assert.deepEqual(decideSignup(event({ capacity: null }), list, 999, now), {
      action: 'insert',
      status: 'going',
    });
  });

  test('never jumps an existing waitlist, even if a spot is somehow free', () => {
    const list = [signup(1, 'going', 0), signup(2, 'waitlist', 1)];
    assert.deepEqual(decideSignup(event(), list, 3, now), { action: 'insert', status: 'waitlist' });
  });

  test('signing up twice is a no-op', () => {
    const list = [signup(1, 'going', 0), signup(2, 'going', 1), signup(3, 'waitlist', 2)];
    assert.deepEqual(decideSignup(event(), list, 1, now), { action: 'none', status: 'going' });
    assert.deepEqual(decideSignup(event(), list, 3, now), { action: 'none', status: 'waitlist' });
  });

  test('cancelled or started events reject', () => {
    assert.deepEqual(decideSignup(event({ status: 'cancelled' }), [], 1, now), {
      action: 'reject',
      reason: 'cancelled',
    });
    assert.deepEqual(decideSignup(event({ startsAt: past }), [], 1, now), {
      action: 'reject',
      reason: 'started',
    });
  });

  test('filling an event one by one: capacity going, the rest waitlisted in order', () => {
    const ev = event({ capacity: 3 });
    /** @type {any[]} */
    let list = [];
    for (let user = 1; user <= 6; user++) {
      const d = decideSignup(ev, list, user, now);
      assert.equal(d.action, 'insert');
      if (d.action === 'insert') list = [...list, signup(user, d.status, user)];
    }
    assert.equal(countGoing(list), 3);
    assert.deepEqual(waitlistInOrder(list).map((s) => s.userId), [4, 5, 6]);
    assert.equal(waitlistPosition(list, 5), 2);
    assert.equal(waitlistPosition(list, 1), null);
  });
});

describe('decideLeave', () => {
  test('going leaves → oldest waitlisted promoted', () => {
    const list = [
      signup(1, 'going', 0),
      signup(2, 'going', 1),
      signup(4, 'waitlist', 5), // later
      signup(3, 'waitlist', 3), // earlier: promoted first
    ];
    const d = decideLeave(event(), list, 1, now);
    assert.deepEqual(d, { action: 'delete', signupId: list[0].id, promote: [3] });
  });

  test('waitlisted leaves → nobody promoted', () => {
    const list = [signup(1, 'going', 0), signup(2, 'going', 1), signup(3, 'waitlist', 2)];
    const d = decideLeave(event(), list, 3, now);
    assert.deepEqual(d, { action: 'delete', signupId: list[2].id, promote: [] });
  });

  test('going leaves with empty waitlist → nobody promoted', () => {
    const list = [signup(1, 'going', 0)];
    assert.deepEqual(decideLeave(event(), list, 1, now), {
      action: 'delete',
      signupId: list[0].id,
      promote: [],
    });
  });

  test('waitlist ties are broken by id', () => {
    const a = signup(7, 'waitlist', 3);
    const b = signup(8, 'waitlist', 3);
    const list = [signup(1, 'going', 0), signup(2, 'going', 0), b, a];
    assert.deepEqual(/** @type {any} */ (decideLeave(event(), list, 1, now)).promote, [7]);
  });

  test('not signed up, cancelled, or started → reject', () => {
    assert.deepEqual(decideLeave(event(), [], 1, now), { action: 'reject', reason: 'not_signed_up' });
    const list = [signup(1, 'going', 0)];
    assert.equal(/** @type {any} */ (decideLeave(event({ status: 'cancelled' }), list, 1, now)).reason, 'cancelled');
    assert.equal(/** @type {any} */ (decideLeave(event({ startsAt: past }), list, 1, now)).reason, 'started');
  });

  test('repeated leaves drain the waitlist in order without exceeding capacity', () => {
    const ev = event({ capacity: 2 });
    let list = [
      signup(1, 'going', 0),
      signup(2, 'going', 1),
      signup(3, 'waitlist', 2),
      signup(4, 'waitlist', 3),
      signup(5, 'waitlist', 4),
    ];
    list = applyLeave(ev, list, 1);
    assert.deepEqual(list.filter((s) => s.status === 'going').map((s) => s.userId).sort(), [2, 3]);
    list = applyLeave(ev, list, 3);
    assert.deepEqual(list.filter((s) => s.status === 'going').map((s) => s.userId).sort(), [2, 4]);
    list = applyLeave(ev, list, 5); // waitlisted user leaves
    list = applyLeave(ev, list, 2);
    assert.deepEqual(list.map((s) => [s.userId, s.status]), [[4, 'going']]);
  });
});

describe('decideCapacityChange', () => {
  const list = () => [
    signup(1, 'going', 0),
    signup(2, 'going', 1),
    signup(3, 'waitlist', 2),
    signup(4, 'waitlist', 3),
    signup(5, 'waitlist', 4),
  ];

  test('raising capacity promotes that many from the waitlist', () => {
    assert.deepEqual(decideCapacityChange(event(), list(), 4), { ok: true, promote: [3, 4] });
  });

  test('raising past the waitlist promotes everyone waiting', () => {
    assert.deepEqual(decideCapacityChange(event(), list(), 50), { ok: true, promote: [3, 4, 5] });
  });

  test('removing the limit promotes everyone waiting', () => {
    assert.deepEqual(decideCapacityChange(event(), list(), null), { ok: true, promote: [3, 4, 5] });
  });

  test('same capacity or lowering to exactly the going count is fine', () => {
    assert.deepEqual(decideCapacityChange(event(), list(), 2), { ok: true, promote: [] });
  });

  test('lowering below the going count is rejected', () => {
    assert.deepEqual(decideCapacityChange(event(), list(), 1), { ok: false, reason: 'below_going', going: 2 });
  });
});

describe('promotions and counts', () => {
  test('never promotes past capacity, even if already over', () => {
    const list = [signup(1, 'going', 0), signup(2, 'going', 1), signup(3, 'going', 2), signup(4, 'waitlist', 3)];
    assert.deepEqual(promotions({ capacity: 2 }, list), []);
    assert.equal(spotsLeft({ capacity: 2 }, list), 0);
  });

  test('summary for the event page', () => {
    const list = [signup(1, 'going', 0), signup(2, 'waitlist', 1)];
    assert.deepEqual(summarize({ capacity: 40 }, list), { going: 1, waitlist: 1, capacity: 40, spotsLeft: 39 });
    assert.deepEqual(summarize({ capacity: null }, list), { going: 1, waitlist: 1, capacity: null, spotsLeft: null });
  });

  test('account deletion promotes into open events only', () => {
    const remaining = [signup(2, 'going', 1), signup(3, 'waitlist', 2)];
    assert.deepEqual(promotionsAfterAccountDeletion(event(), remaining, now), [3]);
    assert.deepEqual(promotionsAfterAccountDeletion(event({ startsAt: past }), remaining, now), []);
    assert.deepEqual(promotionsAfterAccountDeletion(event({ status: 'cancelled' }), remaining, now), []);
  });

  test('every reason has a friendly message', () => {
    for (const reason of ['cancelled', 'started', 'not_signed_up', 'below_going']) {
      assert.equal(typeof MESSAGES[reason], 'string');
    }
  });

  test('messages follow the writing guide', () => {
    for (const message of Object.values(MESSAGES)) {
      assert.match(message, /^[A-Z].*\.$/, message);
      assert.doesNotMatch(message, /!/, message);
      // "sign-ups" is the noun, "sign up" the verb (Words we use).
      assert.doesNotMatch(message, /\bsignups?\b/i, message);
    }
  });
});

describe('permissions', () => {
  const student = { id: 1, role: /** @type {const} */ ('student') };
  const leader = { id: 100, role: /** @type {const} */ ('group_leader') };
  const otherLeader = { id: 101, role: /** @type {const} */ ('group_leader') };
  const admin = { id: 200, role: /** @type {const} */ ('admin') };
  const own = { createdBy: 100 };
  const orphan = { createdBy: null };

  test('only leaders and admins create events', () => {
    assert.equal(canCreateEvent(student), false);
    assert.equal(canCreateEvent(null), false);
    assert.equal(canCreateEvent(leader), true);
    assert.equal(canCreateEvent(admin), true);
  });

  test('leaders manage their own events; admins manage any', () => {
    assert.equal(canManageEvent(leader, own), true);
    assert.equal(canManageEvent(otherLeader, own), false);
    assert.equal(canManageEvent(student, own), false);
    assert.equal(canManageEvent(admin, own), true);
    assert.equal(canManageEvent(null, own), false);
  });

  test('an organizer demoted to student can no longer manage the event', () => {
    assert.equal(canManageEvent({ id: 100, role: 'student' }, own), false);
  });

  test('events with a deleted organizer are admin-only', () => {
    assert.equal(canManageEvent(leader, orphan), false);
    assert.equal(canManageEvent(admin, orphan), true);
    assert.equal(canSeeAttendees(leader, orphan), false);
    assert.equal(canSeeAttendees(admin, orphan), true);
  });

  test('attendee names: organizer and admins only', () => {
    assert.equal(canSeeAttendees(leader, own), true);
    assert.equal(canSeeAttendees(admin, own), true);
    assert.equal(canSeeAttendees(otherLeader, own), false);
    assert.equal(canSeeAttendees(student, own), false);
    assert.equal(canSeeAttendees(null, own), false);
  });
});
