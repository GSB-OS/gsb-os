// The in-memory placeholder listing store (lib/marketplace/store.ts). These
// rules carry over to the Postgres version: active only, newest first, and
// the category filter. Photo rules are in photos.test.js.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { MemoryListingStore } from '../../lib/marketplace/store.ts';

const listing = (overrides = {}) => ({
  sellerId: 1,
  sellerName: 'Test S.',
  sellerEmail: 'test.s@stanford.edu',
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

describe('MemoryListingStore: listing page and My listings', () => {
  test('get returns the details, including the seller email and every photo', async () => {
    const store = new MemoryListingStore({ samples: false });
    const { id } = await store.create(listing({ description: 'Bright', photoUrls: ['/a', '/b'] }));
    const got = await store.get(id);
    assert.equal(got?.sellerEmail, 'test.s@stanford.edu');
    assert.deepEqual(got?.photoUrls, ['/a', '/b']);
    assert.equal(got?.status, 'active');
    assert.equal(got?.soldAt, null);
    assert.equal(await store.get(999), null);
  });

  test('mark as sold sets status and soldAt together and leaves the grid; relist clears both', async () => {
    const store = new MemoryListingStore({ samples: false });
    const { id } = await store.create(listing());
    const at = new Date('2026-11-17T18:00:00Z');
    assert.equal(await store.setStatus(id, 'sold', at), true);
    assert.equal((await store.get(id))?.soldAt?.toISOString(), at.toISOString());
    assert.deepEqual(await store.listActive({ category: null }), []);

    await store.setStatus(id, 'active');
    const back = await store.get(id);
    assert.equal(back?.status, 'active');
    assert.equal(back?.soldAt, null);
    assert.equal((await store.listActive({ category: null })).length, 1);
    assert.equal(await store.setStatus(999, 'sold'), false);
  });

  test('listBySeller splits active and sold, and only shows that seller', async () => {
    const store = new MemoryListingStore({ samples: false });
    const a = await store.create(listing({ title: 'Mine, active' }));
    const b = await store.create(listing({ title: 'Mine, sold' }));
    await store.create(listing({ sellerId: 2, title: 'Not mine' }));
    await store.setStatus(b.id, 'sold');
    assert.deepEqual((await store.listBySeller(1, 'active')).map((l) => l.id), [a.id]);
    assert.deepEqual((await store.listBySeller(1, 'sold')).map((l) => l.title), ['Mine, sold']);
    assert.deepEqual(await store.listBySeller(3, 'active'), []);
  });

  test('update changes the seller-editable fields and nothing else', async () => {
    const store = new MemoryListingStore({ samples: false });
    const { id } = await store.create(listing({ photoUrls: ['/a', '/b'] }));
    await store.setStatus(id, 'sold');
    const before = await store.get(id);
    const photoUrls = ['/b', '/c'];
    assert.equal(
      await store.update(id, { title: 'Desk lamp, brass', description: 'New bulb', category: 'other', priceCents: 0, photoUrls }),
      true,
    );
    photoUrls.push('/d'); // the store keeps its own copy
    const after = await store.get(id);
    assert.equal(after?.title, 'Desk lamp, brass');
    assert.equal(after?.description, 'New bulb');
    assert.equal(after?.category, 'other');
    assert.equal(after?.priceCents, 0);
    assert.deepEqual(after?.photoUrls, ['/b', '/c']);
    assert.equal(after?.coverUrl, '/b');
    assert.equal(after?.status, 'sold');
    assert.equal(after?.sellerId, before?.sellerId);
    assert.equal(after?.createdAt.getTime(), before?.createdAt.getTime());
    assert.equal(await store.update(999, { title: 'x', description: '', category: 'other', priceCents: 0, photoUrls: [] }), false);
  });

  test('delete removes the listing and returns its photo URLs', async () => {
    const store = new MemoryListingStore({ samples: false });
    const { id } = await store.create(listing({ photoUrls: ['/a'] }));
    assert.deepEqual(await store.delete(id), { photoUrls: ['/a'] });
    assert.equal(await store.get(id), null);
    assert.equal(await store.delete(id), null);
  });

  test('a sample sold listing is not in the grid but still opens', async () => {
    const store = new MemoryListingStore();
    const sold = await store.get(4);
    assert.equal(sold?.title, 'Bike lock');
    assert.equal(sold?.status, 'sold');
    assert.ok(sold?.soldAt);
  });
});
