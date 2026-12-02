import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { formatPrice, priceInputValue, contactSellerHref, photoAlt, formatPosted, formatDate, priceHistoryRows, hasPriceChanges } from '../../lib/marketplace/format.js';
import { parsePrice } from '../../lib/marketplace/validation.js';

describe('formatPrice (writing guide: $40, $1,200, Free; never $40.00)', () => {
  const cases = {
    0: 'Free',
    1: '$0.01',
    99: '$0.99',
    4000: '$40',
    2550: '$25.50',
    2505: '$25.05',
    120000: '$1,200',
    120050: '$1,200.50',
    10000000: '$100,000',
  };
  for (const [cents, text] of Object.entries(cases)) {
    test(`${cents} → ${text}`, () => assert.equal(formatPrice(Number(cents)), text));
  }

  test('rejects negative and fractional cents', () => {
    assert.throws(() => formatPrice(-1), RangeError);
    assert.throws(() => formatPrice(1.5), RangeError);
    assert.throws(() => formatPrice(Number.NaN), RangeError);
  });
});

describe('priceInputValue', () => {
  test('free is an empty field', () => assert.equal(priceInputValue(0), ''));
  test('whole and partial dollars, no thousands commas', () => {
    assert.equal(priceInputValue(4000), '40');
    assert.equal(priceInputValue(2550), '25.50');
    assert.equal(priceInputValue(120005), '1200.05');
  });
  test('round-trips through parsePrice', () => {
    for (const cents of [0, 1, 99, 4000, 2550, 120005, 10000000]) {
      assert.deepEqual(parsePrice(priceInputValue(cents)), { ok: true, cents });
    }
  });
});

describe('contactSellerHref', () => {
  test('fills the subject with the listing title', () => {
    assert.equal(
      contactSellerHref({ email: 'bruno@stanford.edu', title: 'IKEA desk' }),
      'mailto:bruno@stanford.edu?subject=GSB%20OS%3A%20IKEA%20desk',
    );
  });

  test('encodes characters that would break the link', () => {
    const href = contactSellerHref({ email: 'a.b@gsb.stanford.edu', title: 'Desk & chair? 50% off #2' });
    assert.equal(href, 'mailto:a.b@gsb.stanford.edu?subject=GSB%20OS%3A%20Desk%20%26%20chair%3F%2050%25%20off%20%232');
    assert.equal(decodeURIComponent(href.split('subject=')[1]), 'GSB OS: Desk & chair? 50% off #2');
  });

  test("an email with ?, & or = can't add headers like cc (SA-29)", () => {
    const href = contactSellerHref({ email: 'x?cc=me%40gmail.com&@stanford.edu', title: 'Desk' });
    const [address, query] = href.slice('mailto:'.length).split('?');
    assert.equal(decodeURIComponent(address), 'x?cc=me%40gmail.com&@stanford.edu');
    assert.deepEqual([...new URLSearchParams(query).keys()], ['subject']);
  });
});

describe('photoAlt', () => {
  test('one photo is just the title', () => assert.equal(photoAlt('IKEA desk, white', 0, 1), 'IKEA desk, white'));
  test('several photos are numbered', () => assert.equal(photoAlt('IKEA desk, white', 1, 3), 'IKEA desk, white, photo 2 of 3'));
});

describe('formatPosted (writing guide: relative time)', () => {
  const now = new Date('2026-11-17T20:00:00Z'); // Tue, Nov 17, 12:00 Pacific
  const ago = (ms) => new Date(now.getTime() - ms);
  const MIN = 60_000;
  const cases = [
    [0, 'just now'],
    [59_000, 'just now'],
    [MIN, '1 min ago'],
    [5 * MIN, '5 min ago'],
    [59 * MIN, '59 min ago'],
    [60 * MIN, '1 h ago'],
    [23 * 60 * MIN, '23 h ago'],
    [24 * 60 * MIN, 'yesterday'],
    [3 * 24 * 60 * MIN, '3 days ago'],
    [7 * 24 * 60 * MIN, 'Tue, Nov 10'],
  ];
  for (const [ms, text] of cases) {
    test(`${ms / MIN} min → ${text}`, () => assert.equal(formatPosted(ago(ms), now), text));
  }

  test('formatDate uses Pacific time', () => {
    // 02:00 UTC on Nov 13 is still Thu, Nov 12 in California.
    assert.equal(formatDate(new Date('2026-11-13T02:00:00Z')), 'Thu, Nov 12');
  });
});

describe('priceHistoryRows (Past prices, newest first)', () => {
  const d = (s) => new Date(s);
  test('labels markdowns, markups, free and the first price', () => {
    const rows = priceHistoryRows([
      { priceCents: 6000, at: null },
      { priceCents: 4000, at: d('2026-11-22T20:00:00Z') },
      { priceCents: 4500, at: d('2026-11-24T20:00:00Z') },
      { priceCents: 0, at: d('2026-11-26T20:00:00Z') },
    ]);
    assert.deepEqual(rows, [
      { price: 'Free', when: 'Thu, Nov 26', change: 'Now free', direction: 'down' },
      { price: '$45', when: 'Tue, Nov 24', change: 'Marked up $5', direction: 'up' },
      { price: '$40', when: 'Sun, Nov 22', change: 'Marked down $20', direction: 'down' },
      { price: '$60', when: 'When listed', change: 'Listed', direction: 'listed' },
    ]);
  });

  test('shows the section only once the price has changed', () => {
    assert.equal(hasPriceChanges([{ priceCents: 1, at: null }]), false);
    assert.equal(hasPriceChanges([{ priceCents: 1, at: null }, { priceCents: 2, at: null }]), true);
  });
});
