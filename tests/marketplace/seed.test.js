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
  test('creates at least 45 listings in every category, some free, some sold, all labeled as samples', async () => {
    const { db, store } = await setup();
    const photos = fakePhotos();
    const result = await seedListings(db, { photos });
    assert.deepEqual(result, { created: SAMPLE_LISTINGS.length, withPhoto: 1 });
    assert.ok(SAMPLE_LISTINGS.length >= 45, `${SAMPLE_LISTINGS.length}`);

    const rows = await all(db);
    assert.equal(rows.length, SAMPLE_LISTINGS.length);
    for (const r of rows) {
      assert.ok(!r.title.startsWith('Sample: '), r.title);
      assert.ok(r.description.endsWith(SAMPLE_DESCRIPTION_NOTE), r.description);
    }
    assert.deepEqual(new Set(rows.map((r) => r.category)), new Set(['furniture', 'electronics', 'books', 'clothing', 'tickets', 'housing', 'other']));
    assert.ok(rows.filter((r) => r.price_cents === 0).length >= 3);
    assert.ok(rows.filter((r) => r.status === 'sold').length >= 5);

    const withPhoto = await Promise.all(rows.map((r) => store.get(r.id)));
    assert.equal(withPhoto.filter((l) => l.photoUrls.length === 1).length, 1);
    await db.close();
  });

  test('without a photo store, saves the samples with no photos', async () => {
    const { db, store } = await setup();
    assert.deepEqual(await seedListings(db), { created: SAMPLE_LISTINGS.length, withPhoto: 0 });
    for (const r of await all(db)) assert.deepEqual((await store.get(r.id)).photoUrls, []);
    await db.close();
  });

  test('running again replaces the samples and deletes their old photo', async () => {
    const { db } = await setup();
    const photos = fakePhotos();
    await seedListings(db, { photos });
    const firstPhoto = (await db.query('select blob_url from listing_photos'))[0].blob_url;
    await seedListings(db, { photos });
    assert.equal((await all(db)).length, SAMPLE_LISTINGS.length);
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
    assert.equal(ids.length, SAMPLE_LISTINGS.length + 2);
    await db.close();
  });

  test('replaces samples from the old format too (title "Sample: ...", note first)', async () => {
    const { db, users, store } = await setup();
    await store.create({
      sellerId: users.student, title: 'Sample: White desk, 120 cm',
      description: 'Sample listing for trying out GSB OS. It isn’t real. Sturdy desk.', category: 'furniture', priceCents: 4000, photoUrls: [],
    });
    await seedListings(db);
    assert.equal((await all(db)).length, SAMPLE_LISTINGS.length);
    await db.close();
  });

  test('looks lived in: posted over about three weeks, several marked down, dates never in the future', async () => {
    const { db, store } = await setup();
    const now = new Date('2026-12-02T20:00:00Z');
    await seedListings(db, { now });
    const rows = await db.query('select created_at from listings');
    const days = rows.map((r) => (now.getTime() - new Date(r.created_at).getTime()) / 86_400_000);
    assert.ok(Math.max(...days) >= 14 && Math.min(...days) >= 0);
    const marked = await db.query('select listing_id from listing_price_changes group by listing_id having count(*) > 1');
    assert.ok(marked.length >= 5, `${marked.length} marked down`);
    const page = await store.listActive({ category: null });
    assert.ok(page.total >= 38);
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
  test('no seller goes over the 12-for-sale limit, and nothing looks like contact details', async () => {
    const { LISTING_LIMITS } = await import('../../lib/marketplace/limits.js');
    const { contactInfoProblem } = await import('../../lib/marketplace/validation.js');
    const active = {};
    for (const s of SAMPLE_LISTINGS) if (!s.sold) active[s.seller] = (active[s.seller] ?? 0) + 1;
    for (const [seller, n] of Object.entries(active)) assert.ok(n <= LISTING_LIMITS.activeMax, `${seller}: ${n}`);
    for (const s of SAMPLE_LISTINGS) assert.equal(contactInfoProblem(`${s.title} ${s.description}`), null, s.title);
  });

  test('each passes the same checks as the listing form', async () => {
    const { sampleText } = await import('../../lib/marketplace/seed.ts');
    for (const s of SAMPLE_LISTINGS) {
      const { title, description } = sampleText(s);
      const result = validateListing({ title, description, category: s.category, price: (s.priceCents / 100).toFixed(2) });
      assert.ok(result.ok, `${s.title}: ${JSON.stringify(result.errors)}`);
    }
  });
});

describe('sample sellers (production and previews)', () => {
  async function bare() {
    const db = wrapPglite(new PGlite());
    await migrate(db);
    return db;
  }

  test('are made once, with .invalid emails, no password, and marked as seeded', async () => {
    const { ensureSampleSellers, SAMPLE_SELLERS, SAMPLE_SELLER_DOMAIN } = await import('../../lib/marketplace/sample-sellers.ts');
    const { isStanfordEmail } = await import('../../lib/auth/email.ts');
    const db = await bare();
    const first = await ensureSampleSellers(db);
    const again = await ensureSampleSellers(db);
    assert.deepEqual(again, first);
    assert.equal(new Set(Object.values(first)).size, SAMPLE_SELLERS.length);
    for (const s of SAMPLE_SELLERS) {
      assert.ok(s.email.endsWith(`@${SAMPLE_SELLER_DOMAIN}`), s.email);
      assert.equal(isStanfordEmail(s.email), false, s.email);
    }
    const rows = await db.query('select role, password_hash, seeded from users');
    assert.equal(rows.length, SAMPLE_SELLERS.length);
    for (const r of rows) assert.deepEqual(r, { role: 'student', password_hash: null, seeded: true });
    await db.close();
  });

  test('own the samples without the seed users, and removing them leaves real listings alone', async () => {
    const { ensureSampleSellers } = await import('../../lib/marketplace/sample-sellers.ts');
    const { removeSampleListings } = await import('../../lib/marketplace/seed.ts');
    const { insertUser } = await import('../../lib/db/users.ts');
    const db = await bare();
    const store = new PostgresListingStore(async () => db);
    const real = await insertUser(db, { email: 'real.student@stanford.edu', name: 'Real Student', role: 'student', passwordHash: null });
    const mine = await store.create({ sellerId: real.id, title: 'Bike', description: 'Blue.', category: 'other', priceCents: 5000, photoUrls: [] });

    const sellers = await ensureSampleSellers(db);
    await seedListings(db, { sellers });
    await seedListings(db, { sellers });
    const rows = await all(db);
    assert.equal(rows.length, SAMPLE_LISTINGS.length + 1);

    assert.equal(await removeSampleListings(db, Object.values(sellers)), SAMPLE_LISTINGS.length);
    assert.deepEqual((await all(db)).map((r) => r.id), [mine.id]);
    await db.close();
  });

  test('samples are flagged in the grid and on the listing page; real listings are not', async () => {
    const { db, users, store } = await setup();
    await seedListings(db);
    const mine = await store.create({ sellerId: users.s2, title: 'Lamp', description: 'Works.', category: 'furniture', priceCents: 1000, photoUrls: [] });
    const page = await store.listActive({ category: null, limit: 100 });
    for (const c of page.listings) assert.equal(c.sample, c.id !== mine.id, c.title);
    assert.equal((await store.get(mine.id)).sample, false);
    assert.equal((await store.get(page.listings.find((c) => c.sample).id)).sample, true);
    await db.close();
  });
});

describe('scripts/marketplace-samples.ts', () => {
  test('does nothing outside Vercel production and preview builds', async () => {
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync(process.execPath, ['scripts/marketplace-samples.ts'], {
      env: { ...process.env, VERCEL_ENV: '', DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none' },
      encoding: 'utf8',
    });
    assert.match(out, /skipped/);
  });
});
