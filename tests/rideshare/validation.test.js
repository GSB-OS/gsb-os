import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { validateTrip, validateFlight, contactInfoProblem, looksLikeStreetAddress, LIMITS } from '../../lib/rideshare/validation.js';
import { parsePacificDateTimeLocal, pacificDateKey } from '../../lib/rideshare/time.js';

const now = new Date('2026-11-11T20:00:00Z');

const good = (o = {}) => ({
  destination: 'SFO',
  originArea: 'GSB campus',
  departAt: '2026-11-13T07:00',
  ...o,
});

/** @param {ReturnType<typeof validateTrip>} r */
const errorsOf = (r) => (r.ok ? {} : r.errors);

describe('validateTrip', () => {
  test('minimal trip, with defaults', () => {
    const r = validateTrip(good(), { now });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.value, {
      destination: 'SFO',
      originArea: 'GSB campus',
      departAt: new Date('2026-11-13T15:00:00Z'), // 7:00 am PST
      flexMinutes: null,
      maxPeople: LIMITS.peopleDefault,
      transport: null,
      estTotalFareCents: null,
      notes: null,
      airport: null,
      direction: null,
    });
  });

  test('every optional field', () => {
    const r = validateTrip(
      good({
        flexMinutes: '15',
        maxPeople: '3',
        transport: 'own_car',
        estTotalFare: '$80.5',
        notes: '  2 big suitcases  ',
        airport: 'sfo',
        direction: 'to_airport',
      }),
      { now },
    );
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.value.flexMinutes, 15);
    assert.equal(r.value.maxPeople, 3);
    assert.equal(r.value.transport, 'own_car');
    assert.equal(r.value.estTotalFareCents, 8050);
    assert.equal(r.value.notes, '2 big suitcases');
    assert.equal(r.value.airport, 'SFO');
    assert.equal(r.value.direction, 'to_airport');
  });

  test('required fields', () => {
    const e = errorsOf(validateTrip({}, { now }));
    assert.deepEqual(Object.keys(e).sort(), ['departAt', 'destination', 'originArea']);
    assert.equal(e.destination, 'Enter a destination.');
  });

  test('time must be in the future and within the limit', () => {
    assert.equal(errorsOf(validateTrip(good({ departAt: '2026-11-10T07:00' }), { now })).departAt, 'Choose a time in the future.');
    assert.match(errorsOf(validateTrip(good({ departAt: '2027-12-01T07:00' }), { now })).departAt ?? '', /next 180 days/);
    assert.equal(errorsOf(validateTrip(good({ departAt: '2026-02-30T07:00' }), { now })).departAt, 'Choose a date and time.');
  });

  test('group size 2–6, flexibility 0–120', () => {
    for (const maxPeople of ['1', '7', '3.5', 'four']) {
      assert.ok(errorsOf(validateTrip(good({ maxPeople }), { now })).maxPeople, maxPeople);
    }
    for (const flexMinutes of ['-5', '121', 'soon']) {
      assert.ok(errorsOf(validateTrip(good({ flexMinutes }), { now })).flexMinutes, flexMinutes);
    }
  });

  test('fare must be a positive dollar amount up to the limit', () => {
    for (const estTotalFare of ['0', '-10', '80.505', 'eighty', '1000.01']) {
      assert.ok(errorsOf(validateTrip(good({ estTotalFare }), { now })).estTotalFare, estTotalFare);
    }
  });

  test('choices are checked', () => {
    assert.ok(errorsOf(validateTrip(good({ transport: 'bike' }), { now })).transport);
    assert.ok(errorsOf(validateTrip(good({ airport: 'LAX', direction: 'to_airport' }), { now })).airport);
  });

  test('airport and direction go together', () => {
    assert.equal(errorsOf(validateTrip(good({ airport: 'SJC' }), { now })).direction, 'Choose to or from the airport.');
    assert.equal(errorsOf(validateTrip(good({ direction: 'from_airport' }), { now })).airport, 'Choose an airport.');
  });

  test('no street addresses in places', () => {
    assert.ok(errorsOf(validateTrip(good({ originArea: '123 Main St' }), { now })).originArea);
    assert.ok(errorsOf(validateTrip(good({ destination: '500 Mission Street' }), { now })).destination);
  });

  test('no contact or payment details in notes', () => {
    assert.match(errorsOf(validateTrip(good({ notes: 'text me 650-555-1234' }), { now })).notes ?? '', /phone/);
  });
});

describe('contactInfoProblem', () => {
  test('flags phone numbers, emails, payment handles and addresses', () => {
    for (const text of [
      'call (650) 555-1234',
      '+1 650.555.1234',
      '6505551234',
      'email me at someone@stanford.edu',
      'venmo me after',
      'Zelle is fine',
      'pay $wakaba-o',
      'pick up at 42 Campus Drive',
    ]) {
      assert.ok(contactInfoProblem(text), text);
    }
  });

  test('leaves ordinary notes alone', () => {
    for (const text of [
      'Flight UA 1234 lands at 11/14/2026 9pm',
      '2 suitcases, meet by the Knight Management Center',
      'Splitting an Uber XL, about $20 each',
      'Leaving from Escondido Village',
      '',
    ]) {
      assert.equal(contactInfoProblem(text), null, text);
    }
  });

  test('general areas are not addresses', () => {
    assert.equal(looksLikeStreetAddress('GSB campus'), false);
    assert.equal(looksLikeStreetAddress('Downtown Palo Alto'), false);
  });
});

describe('validateFlight', () => {
  const airportTrip = { airport: 'SFO', departAt: new Date('2026-11-13T15:00:00Z') };

  test('normalizes the number and defaults the date to the trip day', () => {
    assert.deepEqual(validateFlight({ flightNumber: 'ua 123' }, airportTrip), {
      ok: true,
      value: { flightNumber: 'UA123', flightDate: '2026-11-13', terminal: null },
    });
    assert.deepEqual(validateFlight({ flightNumber: 'B6 2345', flightDate: '2026-11-12' }, airportTrip), {
      ok: true,
      value: { flightNumber: 'B62345', flightDate: '2026-11-12', terminal: null },
    });
  });

  test('empty is fine and stores nothing', () => {
    assert.deepEqual(validateFlight({}, airportTrip), { ok: true, value: { flightNumber: null, flightDate: null, terminal: null } });
  });

  test('bad numbers and far-off dates', () => {
    for (const flightNumber of ['123', 'UNITED 1', 'UA', 'UA12345', '12 345']) {
      const r = validateFlight({ flightNumber }, airportTrip);
      assert.ok(!r.ok && r.errors.flightNumber, flightNumber);
    }
    const r = validateFlight({ flightNumber: 'UA1', flightDate: '2026-11-20' }, airportTrip);
    assert.ok(!r.ok && r.errors.flightDate);
  });

  test('only for airport trips', () => {
    const r = validateFlight({ flightNumber: 'UA1' }, { airport: null, departAt: airportTrip.departAt });
    assert.ok(!r.ok && r.errors.flightNumber === 'Flight details are only for airport rides.');
  });
});

describe('Pacific time', () => {
  test('reads datetime-local as Pacific, in PST and PDT', () => {
    assert.equal(parsePacificDateTimeLocal('2026-11-13T07:00')?.toISOString(), '2026-11-13T15:00:00.000Z');
    assert.equal(parsePacificDateTimeLocal('2026-07-01T07:00')?.toISOString(), '2026-07-01T14:00:00.000Z');
  });
  test('daylight saving edges', () => {
    // Fall back (Nov 1 2026): 1:30 am happens twice; the earlier (PDT) one wins.
    assert.equal(parsePacificDateTimeLocal('2026-11-01T01:30')?.toISOString(), '2026-11-01T08:30:00.000Z');
    // Spring forward (Mar 8 2026): 2:30 am doesn't exist; moved an hour later.
    assert.equal(parsePacificDateTimeLocal('2026-03-08T02:30')?.toISOString(), '2026-03-08T10:30:00.000Z');
  });
  test('rejects malformed values', () => {
    for (const v of ['2026-11-13', '2026-13-01T07:00', '2026-11-13T25:00', 'tomorrow']) {
      assert.equal(parsePacificDateTimeLocal(v), null, v);
    }
  });
  test('date key uses the Pacific day', () => {
    assert.equal(pacificDateKey(new Date('2026-11-14T07:30:00Z')), '2026-11-13');
  });
});

describe('street addresses (review notes on PR #7)', () => {
  test('ordinary phrases with a number and "way" are not addresses', () => {
    for (const t of ['2 friends way out', '3 people on campus way more', '2 bags, leaving from Campus Dr']) {
      assert.equal(looksLikeStreetAddress(t), false, t);
    }
  });
  test('real addresses still are, in any case', () => {
    for (const t of ['42 Campus Drive', '655 Knight Way', '123 main st', '123 main st, apt 4', 'pick up at 42 Campus Drive at 5']) {
      assert.equal(looksLikeStreetAddress(t), true, t);
    }
  });
});

describe('security audit RS-02 and RS-06', () => {
  test('places are screened for contact and payment details too', () => {
    const now = new Date('2026-11-11T20:00:00Z');
    const base = { destination: 'SFO', originArea: 'GSB campus', departAt: '2026-11-13T07:00' };
    assert.match(validateTrip({ ...base, originArea: 'Call 650 555 1234' }, { now }).errors.originArea, /phone number/);
    assert.match(validateTrip({ ...base, destination: 'SFO, venmo @sam' }, { now }).errors.destination, /payment/);
  });
  test('harder-to-spot phone numbers and handles are caught', () => {
    for (const t of ['650 - 555 - 1234', '+44 20 7946 0958', '６５０５５５１２３４', 'pay @sam-r', 'ven mo me']) {
      assert.ok(contactInfoProblem(t), t);
    }
  });
  test('ordinary numbers still pass', () => {
    for (const t of ['UA 1234 on 11/14 at 9:30', 'Meet at 3, back 11pm, 2 bags', 'About $20 each']) {
      assert.equal(contactInfoProblem(t), null, t);
    }
  });
});

describe('terminals (user test 2)', () => {
  const sfo = { airport: 'SFO', departAt: new Date('2026-11-13T15:00:00Z') };
  test('a terminal from that airport, with or without a flight number', () => {
    assert.deepEqual(validateFlight({ terminal: 'I' }, sfo), { ok: true, value: { flightNumber: null, flightDate: null, terminal: 'I' } });
    assert.deepEqual(validateFlight({ flightNumber: 'ua 1', terminal: '2' }, sfo), {
      ok: true,
      value: { flightNumber: 'UA1', flightDate: '2026-11-13', terminal: '2' },
    });
  });
  test("another airport's terminal is refused", () => {
    const r = validateFlight({ terminal: 'A' }, sfo);
    assert.ok(!r.ok && r.errors.terminal === "Choose one of SFO's terminals.");
    assert.ok(validateFlight({ terminal: 'A' }, { airport: 'SJC', departAt: sfo.departAt }).ok);
  });
  test('labels', async () => {
    const { terminalLabel, TERMINALS } = await import('../../lib/rideshare/validation.js');
    assert.equal(terminalLabel('SFO', 'I'), 'International Terminal');
    assert.equal(terminalLabel('OAK', '2'), 'Terminal 2');
    assert.equal(terminalLabel('OAK', 'A'), null);
    assert.equal(terminalLabel(null, '1'), null);
    assert.deepEqual(Object.keys(TERMINALS), ['SFO', 'SJC', 'OAK']);
  });
});
