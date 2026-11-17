import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  hasDeparted,
  seatsLeft,
  seatsLabel,
  isFull,
  decideJoin,
  decideLeave,
  decideClose,
  checkJoinLimits,
  memberVisibility,
  membersForViewer,
  activityForOrganizer,
  activityLabel,
  messageFor,
  JOIN_LIMITS,
  isVisibleInBrowse,
  groupByDay,
  similarTrips,
  normalizeDestination,
  farePerPerson,
  dollars,
  fareSummary,
  MESSAGES,
  DONE,
} from '../../lib/rideshare/trips.js';

const now = new Date('2026-11-11T20:00:00Z'); // 12:00 pm Pacific
const future = new Date('2026-11-13T15:00:00Z'); // 7:00 am Pacific, Nov 13
const past = new Date('2026-11-10T15:00:00Z');

const ORGANIZER = 100;

/** @param {Partial<import('../../lib/rideshare/trips.js').TripState>} o */
const trip = (o = {}) => ({
  id: 1,
  organizerId: ORGANIZER,
  destination: 'SFO',
  departAt: future,
  flexMinutes: null,
  maxPeople: 4,
  status: /** @type {const} */ ('open'),
  ...o,
});

/** @param {...number} ids */
const members = (...ids) => ids.map((userId, i) => ({ userId, joinedAt: new Date(Date.UTC(2026, 10, 1, 12, i)) }));

describe('seats', () => {
  test('the organizer counts as a member', () => {
    assert.equal(seatsLeft(trip(), members(ORGANIZER)), 3);
  });
  test('full at max people, never negative', () => {
    assert.equal(isFull(trip({ maxPeople: 2 }), members(ORGANIZER, 1)), true);
    assert.equal(seatsLeft(trip({ maxPeople: 2 }), members(ORGANIZER, 1, 2)), 0);
  });
  test('label uses the design system wording', () => {
    assert.equal(seatsLabel(trip(), members(ORGANIZER, 1)), '2 of 4 seats left');
    assert.equal(seatsLabel(trip({ maxPeople: 2 }), members(ORGANIZER, 1)), 'Full');
  });
});

describe('decideJoin', () => {
  test('joins an open trip with a spot and returns the activity event', () => {
    assert.deepEqual(decideJoin(trip(), members(ORGANIZER), 1, now, []), {
      ok: true,
      activity: { kind: 'joined', tripId: 1, userId: 1, at: now },
    });
  });
  test("can't join twice, including the organizer", () => {
    assert.deepEqual(decideJoin(trip(), members(ORGANIZER, 1), 1, now, []), { ok: false, reason: 'already_member' });
    assert.deepEqual(decideJoin(trip(), members(ORGANIZER), ORGANIZER, now, []), { ok: false, reason: 'already_member' });
  });
  test('closed trips accept no new members', () => {
    assert.deepEqual(decideJoin(trip({ status: 'closed' }), members(ORGANIZER), 1, now, []), { ok: false, reason: 'closed' });
  });
  test('departed trips accept no new members', () => {
    assert.deepEqual(decideJoin(trip({ departAt: past }), members(ORGANIZER), 1, now, []), { ok: false, reason: 'departed' });
    assert.deepEqual(decideJoin(trip({ departAt: now }), members(ORGANIZER), 1, now, []), { ok: false, reason: 'departed' });
  });
  test('full trips accept no new members', () => {
    assert.deepEqual(decideJoin(trip({ maxPeople: 2 }), members(ORGANIZER, 1), 2, now, []), { ok: false, reason: 'full' });
  });

  test('first click wins: applied one at a time (as the row lock does), the trip never overfills', () => {
    const t = trip({ maxPeople: 4 });
    let list = members(ORGANIZER);
    const clicks = [1, 2, 3, 4, 5, 2];
    const results = [];
    for (const userId of clicks) {
      const d = decideJoin(t, list, userId, now, []);
      results.push(d.ok ? 'in' : d.reason);
      if (d.ok) list = [...list, { userId, joinedAt: now }];
      assert.ok(list.length <= t.maxPeople);
    }
    assert.deepEqual(results, ['in', 'in', 'in', 'full', 'full', 'already_member']);
    assert.deepEqual(list.map((m) => m.userId), [ORGANIZER, 1, 2, 3]);
  });
});

describe('decideLeave', () => {
  test('a member can leave before departure', () => {
    assert.deepEqual(decideLeave(trip(), members(ORGANIZER, 1), 1, now), {
      ok: true,
      activity: { kind: 'left', tripId: 1, userId: 1, at: now },
    });
  });
  test('the organizer closes instead of leaving', () => {
    assert.deepEqual(decideLeave(trip(), members(ORGANIZER, 1), ORGANIZER, now), { ok: false, reason: 'organizer_leave' });
  });
  test('non-members and departed trips', () => {
    assert.deepEqual(decideLeave(trip(), members(ORGANIZER), 1, now), { ok: false, reason: 'not_member' });
    assert.deepEqual(decideLeave(trip({ departAt: past }), members(ORGANIZER, 1), 1, now), { ok: false, reason: 'departed' });
  });
});

describe('decideClose', () => {
  test('only the organizer can close, once', () => {
    assert.deepEqual(decideClose(trip(), ORGANIZER), { ok: true });
    assert.deepEqual(decideClose(trip(), 1), { ok: false, reason: 'not_organizer' });
    assert.deepEqual(decideClose(trip({ status: 'closed' }), ORGANIZER), { ok: false, reason: 'already_closed' });
  });
});

describe('member details (SA-20)', () => {
  const RIDER = 1;
  const OTHER = 2;
  const STRANGER = 3;
  const list = members(ORGANIZER, RIDER, OTHER);
  const rows = [ORGANIZER, RIDER, OTHER].map((userId) => ({
    userId,
    name: `Student ${userId}`,
    email: `s${userId}@stanford.edu`,
    flightNumber: `UA${userId}`,
    flightDate: '2026-11-13',
  }));

  test('the organizer sees every rider, flights included, before and after closing', () => {
    for (const status of /** @type {const} */ (['open', 'closed'])) {
      assert.deepEqual(memberVisibility(trip({ status }), list, ORGANIZER, RIDER), { contact: true, flight: true });
      assert.deepEqual(memberVisibility(trip({ status }), list, ORGANIZER, OTHER), { contact: true, flight: true });
    }
  });

  test('each rider sees their own entry in full', () => {
    assert.deepEqual(memberVisibility(trip(), list, RIDER, RIDER), { contact: true, flight: true });
  });

  test('while the ride is open, riders see nothing about each other or the organizer', () => {
    assert.deepEqual(memberVisibility(trip(), list, RIDER, OTHER), { contact: false, flight: false });
    assert.deepEqual(memberVisibility(trip(), list, RIDER, ORGANIZER), { contact: false, flight: false });
  });

  test('once the organizer closes the ride, riders see names and emails but never flights', () => {
    const closed = trip({ status: 'closed' });
    assert.deepEqual(memberVisibility(closed, list, RIDER, OTHER), { contact: true, flight: false });
    assert.deepEqual(memberVisibility(closed, list, RIDER, ORGANIZER), { contact: true, flight: false });
  });

  test('people outside the ride see nothing, even after closing', () => {
    const closed = trip({ status: 'closed' });
    assert.deepEqual(memberVisibility(closed, list, STRANGER, RIDER), { contact: false, flight: false });
    assert.deepEqual(memberVisibility(closed, list, STRANGER, STRANGER), { contact: false, flight: false });
    assert.deepEqual(membersForViewer(closed, rows, STRANGER), []);
  });

  test('a rider who left loses access', () => {
    const closed = trip({ status: 'closed' });
    assert.deepEqual(memberVisibility(closed, members(ORGANIZER, OTHER), RIDER, OTHER), { contact: false, flight: false });
  });

  test('membersForViewer blanks hidden fields, including the user id', () => {
    const open = membersForViewer(trip(), rows, RIDER);
    assert.deepEqual(open, [
      { userId: null, isYou: false, isOrganizer: true, name: null, email: null, flightNumber: null, flightDate: null },
      { userId: RIDER, isYou: true, isOrganizer: false, name: 'Student 1', email: 's1@stanford.edu', flightNumber: 'UA1', flightDate: '2026-11-13' },
      { userId: null, isYou: false, isOrganizer: false, name: null, email: null, flightNumber: null, flightDate: null },
    ]);

    const closed = membersForViewer(trip({ status: 'closed' }), rows, RIDER);
    assert.deepEqual(closed[2], { userId: OTHER, isYou: false, isOrganizer: false, name: 'Student 2', email: 's2@stanford.edu', flightNumber: null, flightDate: null });

    const organizerView = membersForViewer(trip(), rows, ORGANIZER);
    assert.deepEqual(organizerView.map((m) => m.flightNumber), ['UA100', 'UA1', 'UA2']);
  });
});

describe('join limits (SA-20)', () => {
  const RIDER = 1;
  const HOUR = 60 * 60 * 1000;
  const at = (/** @type {number} */ hoursAgo) => new Date(now.getTime() - hoursAgo * HOUR);
  /** @returns {import('../../lib/rideshare/trips.js').ActivityEvent} */
  const ev = (/** @type {'joined' | 'left'} */ kind, /** @type {number} */ tripId, /** @type {number} */ hoursAgo, userId = RIDER) => ({
    kind,
    tripId,
    userId,
    at: at(hoursAgo),
  });

  test('the limits are 5 joins in 24 hours and an hour before rejoining', () => {
    assert.deepEqual({ ...JOIN_LIMITS }, { maxJoins: 5, windowHours: 24, rejoinAfterMinutes: 60 });
  });

  test('up to 4 recent joins, the fifth is allowed', () => {
    const history = [10, 11, 12, 13].map((id, i) => ev('joined', id, i + 1));
    assert.deepEqual(checkJoinLimits(history, 1, RIDER, now), { ok: true });
  });

  test('a sixth join within 24 hours is refused until the oldest one ages out', () => {
    const history = [10, 11, 12, 13, 14].map((id, i) => ev('joined', id, 20 - i));
    assert.deepEqual(checkJoinLimits(history, 1, RIDER, now), {
      ok: false,
      reason: 'join_limit',
      retryAt: new Date(at(20).getTime() + 24 * HOUR),
    });
  });

  test('leaving does not give a join back', () => {
    const history = [10, 11, 12, 13, 14].flatMap((id, i) => [ev('joined', id, 10 - i), ev('left', id, 9.5 - i)]);
    assert.equal(checkJoinLimits(history, 1, RIDER, now).ok, false);
  });

  test('joins older than 24 hours and other students\' joins do not count', () => {
    const history = [
      ...[10, 11, 12, 13, 14].map((id) => ev('joined', id, 25)),
      ...[10, 11, 12, 13, 14].map((id) => ev('joined', id, 1, 99)),
    ];
    assert.deepEqual(checkJoinLimits(history, 1, RIDER, now), { ok: true });
  });

  test('no rejoining a ride you left within the hour', () => {
    const history = [ev('joined', 1, 2), ev('left', 1, 0.25)];
    assert.deepEqual(checkJoinLimits(history, 1, RIDER, now), {
      ok: false,
      reason: 'rejoin_too_soon',
      retryAt: new Date(at(0.25).getTime() + HOUR),
    });
    // A different ride is fine, and the same ride is fine after an hour.
    assert.deepEqual(checkJoinLimits(history, 2, RIDER, now), { ok: true });
    assert.deepEqual(checkJoinLimits([ev('joined', 1, 3), ev('left', 1, 1)], 1, RIDER, now), { ok: true });
  });

  test('decideJoin applies the limits and requires the history', () => {
    const history = [ev('joined', 1, 2), ev('left', 1, 0.5)];
    const d = decideJoin(trip(), members(ORGANIZER), RIDER, now, history);
    assert.equal(d.ok, false);
    assert.equal(!d.ok && d.reason, 'rejoin_too_soon');
    // @ts-expect-error the history is required
    assert.throws(() => decideJoin(trip(), members(ORGANIZER), RIDER, now));
  });

  test('join-and-leave on every ride stops after 5 rides', () => {
    /** @type {import('../../lib/rideshare/trips.js').ActivityEvent[]} */
    const history = [];
    const joined = [];
    for (let id = 1; id <= 8; id++) {
      const t = trip({ id });
      const list = members(ORGANIZER);
      const j = decideJoin(t, list, RIDER, now, history);
      if (!j.ok) continue;
      joined.push(id);
      history.push(j.activity);
      const l = decideLeave(t, [...list, { userId: RIDER, joinedAt: now }], RIDER, now);
      if (l.ok) history.push(l.activity);
    }
    assert.deepEqual(joined, [1, 2, 3, 4, 5]);
  });

  test('refusals say when to try again, in the design system format', () => {
    assert.equal(
      messageFor({ reason: 'join_limit', retryAt: new Date('2026-11-13T02:00:00Z') }),
      "You've joined 5 rides in the last 24 hours. Try again after Thu, Nov 12 · 6:00 pm.",
    );
    assert.equal(
      messageFor({ reason: 'rejoin_too_soon', retryAt: new Date('2026-11-11T20:40:00Z') }),
      'You left this ride less than an hour ago. Try again after Wed, Nov 11 · 12:40 pm.',
    );
    assert.equal(messageFor({ reason: 'full' }), MESSAGES.full);
    assert.ok(MESSAGES.join_limit.includes(String(JOIN_LIMITS.maxJoins)));
  });
});

describe('organizer activity log (SA-20)', () => {
  const events = [
    { kind: /** @type {const} */ ('joined'), tripId: 1, userId: 1, at: new Date('2026-11-11T18:00:00Z') },
    { kind: /** @type {const} */ ('left'), tripId: 1, userId: 1, at: new Date('2026-11-11T18:05:00Z') },
    { kind: /** @type {const} */ ('joined'), tripId: 2, userId: 2, at: new Date('2026-11-11T18:10:00Z') },
  ];

  test('the organizer sees joins and leaves for their ride, newest first', () => {
    assert.deepEqual(
      activityForOrganizer(trip(), events, ORGANIZER).map((e) => e.kind),
      ['left', 'joined'],
    );
  });

  test('riders and others see no log', () => {
    assert.deepEqual(activityForOrganizer(trip(), events, 1), []);
    assert.deepEqual(activityForOrganizer(trip(), events, 2), []);
  });

  test('each line names the rider, what they did and when', () => {
    assert.equal(activityLabel(events[0], 'Bruno T.'), 'Bruno T. joined · Wed, Nov 11 · 10:00 am');
    assert.equal(activityLabel(events[1], 'Bruno T.'), 'Bruno T. left · Wed, Nov 11 · 10:05 am');
  });
});

describe('browse', () => {
  test('past trips are hidden', () => {
    assert.equal(isVisibleInBrowse(trip({ departAt: past }), now), false);
    assert.equal(isVisibleInBrowse(trip(), now), true);
    assert.equal(hasDeparted(trip(), now), false);
  });

  test('groups by Pacific day, sorted by time', () => {
    const late = trip({ id: 2, departAt: new Date('2026-11-14T07:30:00Z') }); // 11:30 pm Nov 13 Pacific
    const early = trip({ id: 3, departAt: new Date('2026-11-12T16:00:00Z') }); // Nov 12
    const gone = trip({ id: 4, departAt: past });
    const days = groupByDay([late, trip(), gone, early], now);
    assert.deepEqual(
      days.map((d) => [d.date, d.trips.map((t) => t.id)]),
      [
        ['2026-11-12', [3]],
        ['2026-11-13', [1, 2]],
      ],
    );
  });

  test('empty list gives no days', () => {
    assert.deepEqual(groupByDay([], now), []);
  });
});

describe('similarTrips', () => {
  const at = (iso) => new Date(iso);
  const draft = { destination: ' sfo ', departAt: at('2026-11-13T15:00:00Z') };
  const t = (id, o) => ({ ...trip({ id, ...o }), memberCount: o.memberCount ?? 1 });

  test('same destination near that time, closest first', () => {
    const list = [
      t(1, { departAt: at('2026-11-13T16:00:00Z') }), // +60 min
      t(2, { departAt: at('2026-11-13T15:20:00Z') }), // +20 min
      t(3, { departAt: at('2026-11-13T18:00:00Z') }), // +3 h, outside
      t(4, { departAt: at('2026-11-13T15:00:00Z'), destination: 'SJC' }),
    ];
    assert.deepEqual(similarTrips(list, draft, now).map((x) => x.id), [2, 1]);
  });

  test("the other trip's flexibility widens the window", () => {
    const list = [t(1, { departAt: at('2026-11-13T17:00:00Z'), flexMinutes: 30 })]; // +120 min, 90 + 30 allowed
    assert.deepEqual(similarTrips(list, draft, now).map((x) => x.id), [1]);
  });

  test('skips full, closed, departed and your own trips', () => {
    const list = [
      t(1, { memberCount: 4 }),
      t(2, { status: 'closed' }),
      t(3, { departAt: past }),
      t(4, { organizerId: 7 }),
      t(5, {}),
    ];
    assert.deepEqual(similarTrips(list, { ...draft, departAt: future }, now, { excludeUserId: 7 }).map((x) => x.id), [5]);
  });

  test('destination match ignores case and spaces', () => {
    assert.equal(normalizeDestination('  San   Francisco '), normalizeDestination('san francisco'));
  });
});

describe('fare', () => {
  test('per-person split rounds up to a whole dollar', () => {
    assert.equal(farePerPerson(8000, 4), 2000);
    assert.equal(farePerPerson(10000, 3), 3400);
    assert.equal(farePerPerson(null, 3), null);
  });
  test('summary shows the current split and the full-ride split', () => {
    assert.equal(fareSummary(8000, 2, 4), 'About $80 total · $40 each with 2 people, $20 if full');
    assert.equal(fareSummary(8000, 4, 4), 'About $80 total · $20 each with 4 people');
    assert.equal(fareSummary(5050, 1, 2), 'About $51 total · $51 each with 1 person, $26 if full');
    assert.equal(fareSummary(null, 2, 4), null);
  });
  test('prices have no cents and use a thousands comma', () => {
    assert.equal(dollars(4000), '$40');
    assert.equal(dollars(120000), '$1,200');
  });
});

test('every message is a full sentence in the design system wording', () => {
  for (const text of [...Object.values(MESSAGES), ...Object.values(DONE)]) {
    assert.match(text, /\.$/);
    assert.doesNotMatch(text, /!/);
    assert.doesNotMatch(text, /\b(trip|spots?|carpool)\b/i);
  }
});
