// The in-memory placeholder stores (lib/marketplace/store.ts). These rules
// carry over to the Postgres version: active only, newest first, category
// filter, and only photo URLs the store issued are accepted.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { MemoryListingStore, MemoryPhotoStore, PHOTO_PATH } from '../../lib/marketplace/store.ts';

const listing = (overrides = {}) => ({
  sellerId: 1,
  sellerName: 'Test S.',
  title: 'Lamp',
  description: '',
  category: 'furniture',
  priceCents: 1000,
  photoUrls: [],
  ...overrides,
});

describe('MemoryListingStore', () => {
  test('samples: active only, newest first', async () => {
    const store = new MemoryListingStore({ now: new Date('2026-11-17T12:00:00Z') });
    const titles = (await store.listActive({ category: null })).map((l) => l.title);
    assert.deepEqual(titles, ['Microeconomics textbook', 'Moving boxes, about 20', 'IKEA desk, white']);
    assert.equal(store.isPlaceholder, true);
  });

  test('a new listing comes first, with its first photo as the cover', async () => {
    const store = new MemoryListingStore();
    const { id } = await store.create(listing({ title: 'Desk lamp', photoUrls: ['/a', '/b'] }));
    const [first] = await store.listActive({ category: null });
    assert.equal(first.id, id);
    assert.equal(first.title, 'Desk lamp');
    assert.equal(first.coverUrl, '/a');
    assert.equal(first.sellerName, 'Test S.');
  });

  test('no photo means no cover', async () => {
    const store = new MemoryListingStore({ samples: false });
    await store.create(listing());
    assert.equal((await store.listActive({ category: null }))[0].coverUrl, null);
  });

  test('category filter', async () => {
    const store = new MemoryListingStore({ samples: false });
    await store.create(listing({ title: 'Book', category: 'books' }));
    await store.create(listing({ title: 'Chair', category: 'furniture' }));
    assert.deepEqual((await store.listActive({ category: 'books' })).map((l) => l.title), ['Book']);
    assert.deepEqual(await store.listActive({ category: 'tickets' }), []);
  });

  test('changing the input after create does not change the stored listing', async () => {
    const store = new MemoryListingStore({ samples: false });
    const input = listing({ photoUrls: ['/a'] });
    await store.create(input);
    input.photoUrls.push('/b');
    input.photoUrls[0] = '/z';
    assert.equal((await store.listActive({ category: null }))[0].coverUrl, '/a');
  });
});

describe('MemoryPhotoStore', () => {
  test('issues URLs it owns and serves them back', async () => {
    const photos = new MemoryPhotoStore();
    const bytes = new Uint8Array([1, 2, 3]);
    const url = await photos.put({ contentType: 'image/png', bytes });
    assert.ok(url.startsWith(PHOTO_PATH));
    assert.equal(photos.owns(url), true);
    assert.deepEqual(photos.get(url.slice(PHOTO_PATH.length)), { contentType: 'image/png', bytes });
  });

  test('rejects URLs it did not issue', () => {
    const photos = new MemoryPhotoStore();
    for (const url of ['', 'https://example.com/x.jpg', `${PHOTO_PATH}nope`, 'javascript:alert(1)']) {
      assert.equal(photos.owns(url), false, url);
    }
    assert.equal(photos.get('nope'), null);
  });
});
