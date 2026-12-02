import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateListing,
  validatePhotos,
  parsePrice,
  parseCategoryParam,
  parseSearchParam,
  likePattern,
  SEARCH_MAX,
  contactInfoProblem,
  sniffPhotoType,
  CATEGORIES,
  CATEGORY_LABELS,
  LIMITS,
} from '../../lib/marketplace/validation.js';

/** A valid form submission; override fields per test. */
const form = (overrides = {}) => ({
  title: 'IKEA desk, white',
  description: 'Two years old, a few scratches. Pick up near campus.',
  category: 'furniture',
  price: '40',
  ...overrides,
});

const errorsOf = (input) => {
  const r = validateListing(input);
  assert.equal(r.ok, false, 'expected validation to fail');
  return /** @type {any} */ (r).errors;
};

describe('validateListing: valid input', () => {
  test('returns cleaned fields with the price in cents', () => {
    const r = validateListing(form({ title: '  IKEA   desk, white ', description: ' Good shape.\r\nPick up.  ' }));
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.value, {
      title: 'IKEA desk, white',
      description: 'Good shape.\nPick up.',
      category: 'furniture',
      priceCents: 4000,
    });
  });

  test('description is optional', () => {
    const r = validateListing(form({ description: undefined }));
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.value.description, '');
  });

  test('an empty price means free', () => {
    const r = validateListing(form({ price: '' }));
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.value.priceCents, 0);
  });

  test('every category is accepted and has a label', () => {
    assert.equal(CATEGORIES.length, 7);
    for (const category of CATEGORIES) {
      assert.equal(validateListing(form({ category })).ok, true, category);
      assert.match(CATEGORY_LABELS[category], /^[A-Z][a-z]+$/);
    }
  });

  test('limits are inclusive', () => {
    const r = validateListing(form({ title: 'a'.repeat(100), description: 'b'.repeat(2000), price: '100000' }));
    assert.equal(r.ok, true);
  });
});

describe('validateListing: errors', () => {
  test('missing everything gives one message per field', () => {
    assert.deepEqual(errorsOf({}), {
      title: 'Enter a title.',
      category: 'Choose a category.',
    });
  });

  test('title too long', () => {
    assert.equal(errorsOf(form({ title: 'a'.repeat(101) })).title, 'Shorten the title to 100 characters or fewer.');
  });

  test('description too long', () => {
    assert.equal(
      errorsOf(form({ description: 'a'.repeat(2001) })).description,
      'Shorten the description to 2,000 characters or fewer.',
    );
  });

  test('unknown category', () => {
    assert.equal(errorsOf(form({ category: 'cars' })).category, 'Choose a category.');
    assert.equal(errorsOf(form({ category: 'Furniture' })).category, 'Choose a category.');
  });

  test('bad price', () => {
    assert.match(errorsOf(form({ price: 'forty' })).price, /^Enter a price in dollars/);
  });

  test('non-string input is rejected, not thrown on', () => {
    const errors = errorsOf({ title: 42, description: ['x'], category: null, price: {} });
    assert.equal(errors.title, 'Enter a title.');
    assert.equal(errors.category, 'Choose a category.');
    assert.ok(errors.price);
  });
});

describe('no phone numbers or addresses', () => {
  const phones = ['650-555-0123', '(650) 555-0123', '650.555.0123', '6505550123', '+1 650 555 0123'];

  for (const phone of phones) {
    test(`description with ${phone}`, () => {
      assert.equal(
        errorsOf(form({ description: `Text me at ${phone}` })).description,
        'Remove the phone number. Buyers will email you.',
      );
    });
  }

  test('title with a phone number', () => {
    assert.equal(errorsOf(form({ title: 'Desk, call 650 555 0123' })).title, 'Remove the phone number. Buyers will email you.');
  });

  test('street address', () => {
    assert.match(errorsOf(form({ description: 'Pick up at 655 Knight Way' })).description, /^Remove the street address/);
    assert.match(contactInfoProblem('Come to 12 Escondido Rd'), /^Remove the street address/);
  });

  test('email addresses (security audit SA-19)', () => {
    for (const text of ['email me at jane@gmail.com', 'jane.doe@stanford.edu']) {
      assert.equal(contactInfoProblem(text), 'Remove the email address. Buyers already see your Stanford email.', text);
    }
  });

  test('payment handles (security audit SA-19)', () => {
    for (const text of ['Venmo @jane-doe', 'zelle me', 'Cash App works', 'PayPal ok', '$janedoe']) {
      assert.equal(contactInfoProblem(text), 'Remove payment details. Agree on how to pay when you meet.', text);
    }
  });

  test('prices and plain payment words are fine', () => {
    for (const text of ['$40 or best offer', 'Paid $1,200 new', 'Cash only', 'Free to a good home']) {
      assert.equal(contactInfoProblem(text), null, text);
    }
  });

  test('ordinary numbers are fine', () => {
    for (const text of ['Fits a 27 inch monitor', '2 tickets, row 12', 'Model 2024, 15 in', 'Moving out Dec 14', '2 court tickets', '4 lane highway map', '1 way ticket']) {
      assert.equal(contactInfoProblem(text), null, text);
    }
  });
});

describe('parsePrice', () => {
  const ok = {
    '0': 0,
    '': 0,
    '   ': 0,
    '40': 4000,
    '$40': 4000,
    '$ 40': 4000,
    ' 25.5 ': 2550,
    '25.50': 2550,
    '0.99': 99,
    '1200': 120000,
    '1,200': 120000,
    '$1,200.00': 120000,
    '100000': 10000000,
    '100,000': 10000000,
  };
  for (const [input, cents] of Object.entries(ok)) {
    test(`"${input}" → ${cents}`, () => assert.deepEqual(parsePrice(input), { ok: true, cents }));
  }

  test('null, undefined and numbers', () => {
    assert.deepEqual(parsePrice(undefined), { ok: true, cents: 0 });
    assert.deepEqual(parsePrice(null), { ok: true, cents: 0 });
    assert.deepEqual(parsePrice(12.5), { ok: true, cents: 1250 });
  });

  for (const input of ['-5', '25.505', '1,20', '12,00.00', '40 dollars', '1e3', '.5', '5.', 'abc', '$']) {
    test(`"${input}" is invalid`, () => {
      const r = parsePrice(input);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.error, "Enter a price in dollars, like 40 or 25.50. Leave it empty if it's free.");
    });
  }

  test('over the limit', () => {
    assert.deepEqual(parsePrice('100000.01'), { ok: false, error: 'Enter a price of $100,000 or less.' });
    assert.deepEqual(parsePrice('99999999999999999999'), { ok: false, error: 'Enter a price of $100,000 or less.' });
    assert.equal(LIMITS.priceMaxCents, 10000000);
  });
});

describe('validatePhotos', () => {
  const jpg = (size = 1_000_000) => ({ type: 'image/jpeg', size });

  test('no photos is fine', () => assert.equal(validatePhotos([]), null));

  test('accepts JPG, PNG, WebP and HEIC up to 5 MB', () => {
    const types = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'IMAGE/HEIF'];
    assert.equal(validatePhotos(types.map((type) => ({ type, size: 5 * 1024 * 1024 }))), null);
  });

  test('more than 5', () => {
    assert.equal(validatePhotos(Array.from({ length: 7 }, () => jpg())), 'Add up to 5 photos. Remove 2 to continue.');
  });

  test('wrong type names the photo', () => {
    assert.equal(validatePhotos([{ type: 'application/pdf', size: 10 }]), "That photo isn't a JPG, PNG, WebP or HEIC file. Pick a different one.");
    assert.equal(validatePhotos([jpg(), { type: 'image/gif', size: 10 }]), "Photo 2 isn't a JPG, PNG, WebP or HEIC file. Pick a different one.");
    assert.match(validatePhotos([{ size: 10 }]), /isn't a JPG/);
  });

  test('too large', () => {
    assert.equal(validatePhotos([jpg(5 * 1024 * 1024 + 1)]), 'That photo is larger than 5 MB. Pick a smaller one.');
  });

  test('empty file', () => {
    assert.equal(validatePhotos([jpg(), jpg(0)]), 'Photo 2 is empty. Pick a different one.');
  });
});

describe('parseCategoryParam', () => {
  test('known category', () => assert.equal(parseCategoryParam('books'), 'books'));
  test('unknown or missing means all', () => {
    for (const v of [undefined, null, '', 'cars', 'BOOKS', ['books']]) assert.equal(parseCategoryParam(v), null);
  });
});

describe('sniffPhotoType (checks the file, not the declared type)', () => {
  const bytes = (...parts) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
  test('JPEG, PNG, WebP and HEIC signatures', () => {
    assert.equal(sniffPhotoType(bytes([0xff, 0xd8, 0xff, 0xe0], 'rest')), 'image/jpeg');
    assert.equal(sniffPhotoType(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a], 'rest')), 'image/png');
    assert.equal(sniffPhotoType(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 ')), 'image/webp');
    assert.equal(sniffPhotoType(bytes([0, 0, 0, 24], 'ftypheic', 'rest')), 'image/heic');
    assert.equal(sniffPhotoType(bytes([0, 0, 0, 24], 'ftypmif1', 'rest')), 'image/heic');
  });
  test('anything else is rejected', () => {
    for (const b of [
      bytes('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      bytes('GIF89a....'),
      bytes('%PDF-1.7'),
      bytes([0, 0, 0, 24], 'ftypavif', 'rest'),
      bytes('RIFF', [1, 2, 3, 4], 'WAVE'),
      bytes([0xff, 0xd8]),
      new Uint8Array(0),
    ]) {
      assert.equal(sniffPhotoType(b), null);
    }
  });
});

describe('parseSearchParam', () => {
  test('trims and collapses spaces', () => assert.equal(parseSearchParam('  ikea   desk '), 'ikea desk'));
  test('nothing to search is null', () => {
    for (const v of [undefined, null, '', '   ', ['desk']]) assert.equal(parseSearchParam(v), null);
  });
  test(`cut to ${SEARCH_MAX} characters`, () => assert.equal(parseSearchParam('a'.repeat(500)).length, SEARCH_MAX));
});

describe('likePattern', () => {
  test('wraps in %', () => assert.equal(likePattern('desk'), '%desk%'));
  test('escapes backslash, % and _', () => assert.equal(likePattern('50%_a\\b'), '%50\\%\\_a\\\\b%'));
});

describe('parseSortParam', () => {
  test('known sorts pass through; anything else is newest', async () => {
    const { parseSortParam } = await import('../../lib/marketplace/validation.js');
    assert.equal(parseSortParam('price-low'), 'price-low');
    assert.equal(parseSortParam('price-high'), 'price-high');
    assert.equal(parseSortParam('newest'), 'newest');
    assert.equal(parseSortParam('cheapest'), 'newest');
    assert.equal(parseSortParam(['price-low']), 'newest');
    assert.equal(parseSortParam(undefined), 'newest');
  });
});
