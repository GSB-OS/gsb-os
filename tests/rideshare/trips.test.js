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
  canSeeMemberDetails,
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
  test('joins an open trip with a spot', () => {
    assert.deepEqual(decideJoin(trip(), members(ORGANIZER), 1, now), { ok: true });
  });
  test("can't join twice, including the organizer", () => {
    assert.deepEqual(decideJoin(trip(), members(ORGANIZER, 1), 1, now), { ok: false, reason: 'already_member' });
    assert.deepEqual(decideJoin(trip(), members(ORGANIZER), ORGANIZER, now), { ok: false, reason: 'already_member' });
  });
  test('closed trips accept no new members', () => {
    assert.deepEqual(decideJoin(trip({ status: 'closed' }), members(ORGANIZER), 1, now), { ok: false, reason: 'closed' });
  });
  test('departed trips accept no new members', () => {
    assert.deepEqual(decideJoin(trip({ departAt: past }), members(ORGANIZER), 1, now), { ok: false, reason: 'departed' });
    assert.deepEqual(decideJoin(trip({ departAt: now }), members(ORGANIZER), 1, now), { ok: false, reason: 'departed' });
  });
  test('full trips accept no new members', () => {
    assert.deepEqual(decideJoin(trip({ maxPeople: 2 }), members(ORGANIZER, 1), 2, now), { ok: false, reason: 'full' });
  });

  test('first click wins: applied one at a time (as the row lock does), the trip never overfills', () => {
    const t = trip({ maxPeople: 4 });
    let list = members(ORGANIZER);
    const clicks = [1, 2, 3, 4, 5, 2];
    const results = [];
    for (const userId of clicks) {
      const d = decideJoin(t, list, userId, now);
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
    assert.deepEqual(decideLeave(trip(), members(ORGANIZER, 1), 1, now), { ok: true });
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

test('member details are visible only to members of the same trip', () => {
  const list = members(ORGANIZER, 1);
  assert.equal(canSeeMemberDetails(list, 1), true);
  assert.equal(canSeeMemberDetails(list, ORGANIZER), true);
  assert.equal(canSeeMemberDetails(list, 2), false);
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

describe('flight visibility (SA-20)', () => {
  test('a flight is shown to its rider and the organizer only', async () => {
    const { canSeeFlight } = await import('../../lib/rideshare/trips.js');
    const t = trip();
    assert.equal(canSeeFlight(7, t, 7), true, 'their own');
    assert.equal(canSeeFlight(ORGANIZER, t, 7), true, 'the organizer');
    assert.equal(canSeeFlight(8, t, 7), false, 'another rider');
  });
});

describe('destination filters', () => {
  test('airport rides go under their airport in both directions; presets by name; the rest is other', async () => {
    const { destinationKey, parseDestinationParam } = await import('../../lib/rideshare/trips.js');
    assert.equal(destinationKey('SFO', 'SFO'), 'sfo');
    assert.equal(destinationKey('GSB campus', 'SJC'), 'sjc');
    assert.equal(destinationKey(' san  francisco ', null), 'sf');
    assert.equal(destinationKey('Lake Tahoe', null), 'tahoe');
    assert.equal(destinationKey('Napa', null), 'other');
    assert.equal(parseDestinationParam('tahoe'), 'tahoe');
    assert.equal(parseDestinationParam('mars'), null);
    assert.equal(parseDestinationParam(['sfo']), null);
  });
});

test('fare summary needs at least one person', () => {
  assert.equal(fareSummary(8000, 0, 4), null);
});
