// The Marketplace sample listings (lib/marketplace/seed.ts), against a real
// Postgres (PGlite, in memory). Never touches .data/ or a DATABASE_URL database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import { PostgresListingStore } from '../../lib/marketplace/store.ts';
import { sniffPhotoType, validateListing } from '../../lib/marketplace/validation.js';
import {
  placeholderPng,
  SAMPLE_DESCRIPTION_NOTE,
  SAMPLE_LISTINGS,
  SAMPLE_TITLE_PREFIX,
  seedListings,
} from '../../lib/marketplace/seed.ts';

async function setup() {
  const db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db);
  const users = await seedUserIds(db);
  const store = new PostgresListingStore(async () => db);
  return { db, users, store };
}

/** A stand-in photo store that records what the seed puts and deletes. */
function fakePhotos() {
  let n = 0;
  const puts = [];
  const deleted = [];
  return {
    puts,
    deleted,
    async put(photo, uploaderId) {
      puts.push({ photo, uploaderId });
      return { ok: true, url: `https://x.public.blob.vercel-storage.com/marketplace/${uploaderId}/sample-${++n}.png` };
    },
    async delete(url) {
      deleted.push(url);
    },
  };
}

const all = (db) => db.query('select id, seller_id, title, description, category, price_cents, status from listings order by id');

describe('seedListings', () => {
  test('creates one listing with a photo, one free and one sold, all labeled as samples', async () => {
    const { db, store } = await setup();
    const photos = fakePhotos();
    const result = await seedListings(db, { photos });
    assert.deepEqual(result, { created: SAMPLE_LISTINGS.length, withPhoto: 1 });

    const rows = await all(db);
    assert.equal(rows.length, 3);
    for (const r of rows) {
      assert.ok(r.title.startsWith(SAMPLE_TITLE_PREFIX), r.title);
      assert.ok(r.description.startsWith(SAMPLE_DESCRIPTION_NOTE), r.description);
    }
    assert.equal(rows.filter((r) => r.price_cents === 0).length, 1);
    assert.equal(rows.filter((r) => r.status === 'sold').length, 1);

    const withPhoto = await Promise.all(rows.map((r) => store.get(r.id)));
    assert.equal(withPhoto.filter((l) => l.photoUrls.length === 1).length, 1);
    await db.close();
  });

  test('without a photo store, saves the samples with no photos', async () => {
    const { db, store } = await setup();
    assert.deepEqual(await seedListings(db), { created: 3, withPhoto: 0 });
    for (const r of await all(db)) assert.deepEqual((await store.get(r.id)).photoUrls, []);
    await db.close();
  });

  test('running again replaces the samples and deletes their old photo', async () => {
    const { db } = await setup();
    const photos = fakePhotos();
    await seedListings(db, { photos });
    const firstPhoto = (await db.query('select blob_url from listing_photos'))[0].blob_url;
    await seedListings(db, { photos });
    assert.equal((await all(db)).length, 3);
    assert.deepEqual(photos.deleted, [firstPhoto]);
    await db.close();
  });

  test("leaves a seed user's own listings and other students' listings alone", async () => {
    const { db, users, store } = await setup();
    const own = await store.create({
      sellerId: users.student, title: 'Sample: my real bike', description: 'Not from the seed.',
      category: 'other', priceCents: 100, photoUrls: [],
    });
    const other = await store.create({
      sellerId: users.s3, title: 'Desk chair', description: '', category: 'furniture', priceCents: 2000, photoUrls: [],
    });
    await seedListings(db);
    await seedListings(db);
    const ids = (await all(db)).map((r) => r.id);
    assert.ok(ids.includes(own.id));
    assert.ok(ids.includes(other.id));
    assert.equal(ids.length, 5);
    await db.close();
  });
});

describe('placeholderPng', () => {
  test('is a valid PNG the upload check accepts', () => {
    const png = placeholderPng(40, 30);
    assert.equal(sniffPhotoType(png), 'image/png');
    const buf = Buffer.from(png);
    assert.equal(buf.readUInt32BE(16), 40);
    assert.equal(buf.readUInt32BE(20), 30);
    const idatLen = buf.readUInt32BE(33);
    assert.equal(buf.toString('ascii', 37, 41), 'IDAT');
    const raw = inflateSync(buf.subarray(41, 41 + idatLen));
    assert.equal(raw.length, (40 * 3 + 1) * 30);
  });
});

describe('SAMPLE_LISTINGS', () => {
  test('each passes the same checks as the listing form', async () => {
    const { sampleText } = await import('../../lib/marketplace/seed.ts');
    for (const s of SAMPLE_LISTINGS) {
      const { title, description } = sampleText(s);
      const result = validateListing({ title, description, category: s.category, price: (s.priceCents / 100).toFixed(2) });
      assert.ok(result.ok, `${s.title}: ${JSON.stringify(result.errors)}`);
    }
  });
});
