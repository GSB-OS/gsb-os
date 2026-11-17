import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { formatPrice, priceInputValue, contactSellerHref, photoAlt } from '../../lib/marketplace/format.js';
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
});

describe('photoAlt', () => {
  test('one photo is just the title', () => assert.equal(photoAlt('IKEA desk, white', 0, 1), 'IKEA desk, white'));
  test('several photos are numbered', () => assert.equal(photoAlt('IKEA desk, white', 1, 3), 'IKEA desk, white, photo 2 of 3'));
});
