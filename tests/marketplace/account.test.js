// Deleting an account removes the student's listings and photos, and nobody
// else's (CLAUDE.md hard rule 5; security audit SA-04).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { deleteMarketplaceDataForUser } from '../../lib/marketplace/account.ts';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import { PostgresListingStore } from '../../lib/marketplace/store.ts';
import { MemoryPhotoStore, PHOTO_PATH } from '../../lib/marketplace/photos.ts';

async function setup() {
  const db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db);
  const users = await seedUserIds(db);
  return { db, A: users.student, B: users.s2, listings: new PostgresListingStore(async () => db) };
}

const listing = (sellerId, photoUrls) => ({
  sellerId, title: 'Thing', description: '', category: 'other', priceCents: 0, photoUrls,
});
const png = () => ({ contentType: 'image/png', bytes: new Uint8Array(1) });
const put = async (photos, user) => {
  const r = await photos.put(png(), user);
  assert.ok(r.ok);
  return r.url;
};
const exists = (photos, url) => photos.get(url.slice(PHOTO_PATH.length)) !== null;

test("removes the student's active and sold listings and all their photos, and only theirs", async () => {
  const { db, A, B, listings } = await setup();
  const photos = new MemoryPhotoStore();

  const a1 = await put(photos, A);
  const a2 = await put(photos, A);
  const aLoose = await put(photos, A); // picked in a form, never saved
  const b1 = await put(photos, B);
  const active = await listings.create(listing(A, [a1]));
  const sold = await listings.create(listing(A, [a2]));
  await listings.setStatus(sold.id, 'sold');
  const theirs = await listings.create(listing(B, [b1]));
  await photos.attach([a1], active.id, A);
  await photos.attach([a2], sold.id, A);
  await photos.attach([b1], theirs.id, B);

  assert.deepEqual(await deleteMarketplaceDataForUser(A, { listings, photos }), { listings: 2, photos: 3 });

  assert.equal(await listings.get(active.id), null);
  assert.equal(await listings.get(sold.id), null);
  for (const url of [a1, a2, aLoose]) assert.equal(exists(photos, url), false, url);

  assert.ok(await listings.get(theirs.id), "B's listing stays");
  assert.equal(exists(photos, b1), true, "B's photo stays");
  await db.close();
});

test('a student with nothing in Marketplace is fine', async () => {
  const { db, A, listings } = await setup();
  assert.deepEqual(await deleteMarketplaceDataForUser(A, { listings, photos: new MemoryPhotoStore() }), { listings: 0, photos: 0 });
  await db.close();
});
