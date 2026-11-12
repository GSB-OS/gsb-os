import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateEvent,
  parseCapacity,
  parseCategoryParam,
  isCategory,
  CATEGORIES,
  LIMITS,
} from '../../lib/events/validation.js';

const now = new Date('2026-11-09T20:00:00Z'); // Mon 9 Nov 2026, 12:00 Pacific

/** A valid form submission; override fields per test. */
const form = (overrides = {}) => ({
  title: 'Consulting Club case practice',
  description: 'Bring a partner. We will run two cases.',
  category: 'career',
  location: 'Knight Management Center, room 102',
  startsAt: '2026-11-12T18:00',
  endsAt: '2026-11-12T19:30',
  capacity: '25',
  ...overrides,
});

const errorsOf = (input) => {
  const r = validateEvent(input, { now });
  assert.equal(r.ok, false, 'expected validation to fail');
  return /** @type {any} */ (r).errors;
};

describe('validateEvent: valid input', () => {
  test('returns cleaned fields with Pacific times converted to UTC', () => {
    const r = validateEvent(form({ title: '  Consulting Club case practice  ' }), { now });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.value.title, 'Consulting Club case practice');
    assert.equal(r.value.category, 'career');
    assert.equal(r.value.startsAt.toISOString(), '2026-11-13T02:00:00.000Z'); // 18:00 PST
    assert.equal(r.value.endsAt.toISOString(), '2026-11-13T03:30:00.000Z');
    assert.equal(r.value.capacity, 25);
  });

  test('empty optional fields become null; empty capacity means no limit', () => {
    const r = validateEvent(form({ description: '   ', location: '', capacity: '' }), { now });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.value.description, null);
    assert.equal(r.value.location, null);
    assert.equal(r.value.capacity, null);
  });

  test('accepts Date objects for times', () => {
    const r = validateEvent(
      form({ startsAt: new Date('2026-11-20T01:00:00Z'), endsAt: new Date('2026-11-20T03:00:00Z') }),
      { now },
    );
    assert.equal(r.ok, true);
  });

  test('every category is accepted', () => {
    for (const category of CATEGORIES) {
      assert.equal(validateEvent(form({ category }), { now }).ok, true, category);
    }
  });

  test('summer times use PDT', () => {
    const r = validateEvent(form({ startsAt: '2027-07-01T18:00', endsAt: '2027-07-01T20:00' }), { now });
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.value.startsAt.toISOString(), '2027-07-02T01:00:00.000Z');
  });
});

describe('validateEvent: title, description, location', () => {
  test('title length 3–120 after trimming', () => {
    assert.ok(errorsOf(form({ title: '  ab ' })).title);
    assert.ok(errorsOf(form({ title: 'x'.repeat(LIMITS.titleMax + 1) })).title);
    assert.ok(errorsOf(form({ title: undefined })).title);
    assert.equal(validateEvent(form({ title: 'abc' }), { now }).ok, true);
    assert.equal(validateEvent(form({ title: 'x'.repeat(LIMITS.titleMax) }), { now }).ok, true);
  });

  test('description up to 2000 characters, CRLF counted as one', () => {
    assert.ok(errorsOf(form({ description: 'x'.repeat(LIMITS.descriptionMax + 1) })).description);
    assert.equal(validateEvent(form({ description: 'x'.repeat(LIMITS.descriptionMax) }), { now }).ok, true);
    const crlf = 'ab\r\n'.repeat(500); // 2000 chars with CRLF, 1500 with LF
    assert.equal(validateEvent(form({ description: crlf }), { now }).ok, true);
  });

  test('location up to 200 characters', () => {
    assert.ok(errorsOf(form({ location: 'x'.repeat(LIMITS.locationMax + 1) })).location);
  });
});

describe('validateEvent: category', () => {
  test('rejects unknown, wrong case, or missing categories', () => {
    for (const category of ['party', 'Sports', '', undefined, 3]) {
      assert.ok(errorsOf(form({ category })).category, String(category));
    }
  });
});

describe('validateEvent: dates', () => {
  test('end must be after start', () => {
    assert.ok(errorsOf(form({ endsAt: '2026-11-12T18:00' })).endsAt);
    assert.ok(errorsOf(form({ endsAt: '2026-11-12T17:00' })).endsAt);
  });

  test("can't start in the past", () => {
    assert.ok(errorsOf(form({ startsAt: '2026-11-09T11:59', endsAt: '2026-11-09T13:00' })).startsAt);
    assert.equal(
      validateEvent(form({ startsAt: '2026-11-09T12:00', endsAt: '2026-11-09T13:00' }), { now }).ok,
      true,
    );
  });

  test('malformed dates get a friendly message', () => {
    const errors = errorsOf(form({ startsAt: 'next tuesday', endsAt: '2026-02-30T10:00' }));
    assert.equal(errors.startsAt, 'Enter a start date and time.');
    assert.equal(errors.endsAt, 'Enter an end date and time.');
  });

  test('an event across the fall-back night is 1 hour longer in UTC than on the clock', () => {
    const r = validateEvent(
      form({ startsAt: '2027-11-06T23:00', endsAt: '2027-11-07T03:00' }),
      { now },
    );
    assert.equal(r.ok, true);
    if (r.ok) assert.equal((r.value.endsAt.getTime() - r.value.startsAt.getTime()) / 3_600_000, 5);
  });
});

describe('validateEvent: capacity', () => {
  test('rejects zero, negatives, decimals and text', () => {
    for (const capacity of ['0', '-5', '2.5', 'ten', '1e3', 0, 2.5, String(LIMITS.capacityMax + 1)]) {
      assert.ok(errorsOf(form({ capacity })).capacity, String(capacity));
    }
  });

  test('parseCapacity', () => {
    assert.equal(parseCapacity(' 40 '), 40);
    assert.equal(parseCapacity(40), 40);
    assert.equal(parseCapacity(''), null);
    assert.equal(parseCapacity(null), null);
    assert.equal(parseCapacity(undefined), null);
    assert.equal(parseCapacity('abc'), undefined);
  });
});

test('reports every problem at once', () => {
  const errors = errorsOf({ title: '', category: 'x', startsAt: '', endsAt: '', capacity: '-1' });
  assert.deepEqual(Object.keys(errors).sort(), ['capacity', 'category', 'endsAt', 'startsAt', 'title']);
});

test('category filter parameter', () => {
  assert.equal(parseCategoryParam('sports'), 'sports');
  assert.equal(parseCategoryParam('all'), null);
  assert.equal(parseCategoryParam(undefined), null);
  assert.equal(isCategory('career'), true);
});

describe('validateEvent: messages follow the writing guide', () => {
  // design-system/voice-and-writing.md: errors say what to do, in full
  // sentences with a period, sentence case, no exclamation marks, at most two
  // short sentences, and numbers with thousands separators.
  const cases = [
    form({ title: '' }),
    form({ title: 'ab' }),
    form({ title: 'x'.repeat(121) }),
    form({ description: 'x'.repeat(2001) }),
    form({ location: 'x'.repeat(201) }),
    form({ category: 'party' }),
    form({ startsAt: 'soon', endsAt: 'later' }),
    form({ startsAt: '2026-11-01T10:00' }),
    form({ endsAt: '2026-11-12T17:00' }),
    form({ capacity: '0' }),
  ];
  const messages = cases.flatMap((input) => Object.values(errorsOf(input)));

  test('each case produces a message', () => {
    assert.ok(messages.length >= cases.length);
  });

  for (const message of new Set(messages)) {
    test(`"${message}"`, () => {
      assert.match(message, /^[A-Z]/, 'starts with a capital');
      assert.match(message, /\.$/, 'ends with a period');
      assert.doesNotMatch(message, /!/, 'no exclamation marks');
      assert.ok(message.split('. ').length <= 2, 'at most two sentences');
      assert.doesNotMatch(message, /\d{4,}/, 'big numbers use a thousands separator');
      assert.doesNotMatch(message, /\b(must|invalid|valid|error)\b/i, 'says what to do, no blame');
    });
  }

  test('specific messages', () => {
    assert.equal(errorsOf(form({ title: '' })).title, 'Enter a title.');
    assert.equal(errorsOf(form({ title: 'ab' })).title, 'Write at least 3 characters.');
    assert.equal(errorsOf(form({ category: 'party' })).category, 'Choose a category.');
    assert.equal(errorsOf(form({ startsAt: '2026-11-01T10:00' })).startsAt, 'Choose a time in the future.');
    assert.equal(
      errorsOf(form({ capacity: '0' })).capacity,
      'Enter a whole number from 1 to 10,000. Leave it empty for no limit.',
    );
  });
});
