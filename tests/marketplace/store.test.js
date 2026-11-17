// The Marketplace migration and the Postgres listing store, against a real
// Postgres (PGlite, in memory). Never touches .data/ or a DATABASE_URL database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import { PostgresListingStore, PhotoTakenError, GRID_LIMIT } from '../../lib/marketplace/store.ts';

/** A fresh, migrated database with the seed users, and a store on it. */
async function setup() {
  const db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db);
  const users = await seedUserIds(db);
  const store = new PostgresListingStore(async () => db);
  return { db, users, store };
}

const listing = (sellerId, overrides = {}) => ({
  sellerId,
  title: 'IKEA desk, white',
  description: '',
  category: 'furniture',
  priceCents: 4000,
  photoUrls: [],
  ...overrides,
});

describe('migration: the database enforces the plan', () => {
  test('creates listings and listing_photos', async () => {
    const { db } = await setup();
    const tables = await db.query(
      "select table_name from information_schema.tables where table_name like 'listing%' order by 1",
    );
    assert.deepEqual(tables.map((t) => t.table_name), ['listing_photos', 'listings']);
    await db.close();
  });

  test('category, price range, title length and the sold / sold_at pairing', async () => {
    const { db, users } = await setup();
    const insert = (cols) =>
      db.query(
        `insert into listings (seller_id, title, category, price_cents, status, sold_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [users.student, cols.title ?? 'Desk', cols.category ?? 'furniture', cols.price ?? 0, cols.status ?? 'active', cols.soldAt ?? null],
      );
    await assert.rejects(insert({ category: 'cars' }));
    await assert.rejects(insert({ price: -1 }));
    await assert.rejects(insert({ price: 10000001 }));
    await assert.rejects(insert({ title: '   ' }));
    await assert.rejects(insert({ title: 'x'.repeat(101) }));
    await assert.rejects(insert({ status: 'sold' }), 'sold needs sold_at');
    await assert.rejects(insert({ status: 'active', soldAt: new Date() }), 'active must not have sold_at');
    await insert({ price: 10000000, status: 'sold', soldAt: new Date() });
    await db.close();
  });

  test('no phone, address, payment or contact columns', async () => {
    const { db } = await setup();
    const cols = await db.query(
      "select column_name from information_schema.columns where table_name in ('listings', 'listing_photos')",
    );
    for (const { column_name } of cols) {
      assert.doesNotMatch(column_name, /phone|address|email|venmo|payment|contact/, column_name);
    }
    await db.close();
  });

  test('a photo can only be on one listing, and positions are 0-4, one each', async () => {
    const { db, users, store } = await setup();
    const a = await store.create(listing(users.student));
    const b = await store.create(listing(users.student));
    await db.query("insert into listing_photos (listing_id, blob_url, position) values ($1, '/p/1', 0)", [a.id]);
    await assert.rejects(db.query("insert into listing_photos (listing_id, blob_url, position) values ($1, '/p/1', 0)", [b.id]));
    await assert.rejects(db.query("insert into listing_photos (listing_id, blob_url, position) values ($1, '/p/2', 0)", [a.id]));
    await assert.rejects(db.query("insert into listing_photos (listing_id, blob_url, position) values ($1, '/p/3', 5)", [a.id]));
    await db.close();
  });

  test("deleting an account deletes its listings and their photo rows, and nobody else's", async () => {
    const { db, users, store } = await setup();
    const mine = await store.create(listing(users.student, { photoUrls: ['/p/mine'] }));
    const theirs = await store.create(listing(users.s2, { photoUrls: ['/p/theirs'] }));
    await db.query('delete from users where id = $1', [users.student]);
    assert.equal(await store.get(mine.id), null);
    assert.deepEqual((await db.query('select blob_url from listing_photos')).map((r) => r.blob_url), ['/p/theirs']);
    assert.ok(await store.get(theirs.id));
    await db.close();
  });
});

describe('PostgresListingStore', () => {
  test('grid: active only, newest first, with the cover photo and "First L." seller name', async () => {
    const { db, users, store } = await setup();
    const old = await store.create(listing(users.s2, { title: 'Old' }));
    await db.query("update listings set created_at = now() - interval '1 day' where id = $1", [old.id]);
    const sold = await store.create(listing(users.student, { title: 'Sold' }));
    await store.setStatus(sold.id, 'sold');
    await store.create(listing(users.student, { title: 'New', photoUrls: ['/p/a', '/p/b'] }));

    const grid = await store.listActive({ category: null });
    assert.deepEqual(grid.map((l) => l.title), ['New', 'Old']);
    assert.equal(grid[0].coverUrl, '/p/a');
    assert.equal(grid[0].sellerName, 'Sam R.');
    assert.equal(grid[1].coverUrl, null);
    assert.equal(grid[1].sellerName, 'Casey P.');
    await db.close();
  });

  test('category filter', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student, { title: 'Book', category: 'books' }));
    await store.create(listing(users.student, { title: 'Chair' }));
    assert.deepEqual((await store.listActive({ category: 'books' })).map((l) => l.title), ['Book']);
    assert.deepEqual(await store.listActive({ category: 'tickets' }), []);
    await db.close();
  });

  test(`the grid returns at most ${GRID_LIMIT} listings`, async () => {
    const { db, users, store } = await setup();
    await db.query(
      `insert into listings (seller_id, title, category, price_cents)
       select $1, 'Item ' || n, 'other', 0 from generate_series(1, ${GRID_LIMIT + 5}) as n`,
      [users.student],
    );
    assert.equal((await store.listActive({ category: null })).length, GRID_LIMIT);
    await db.close();
  });

  test('get returns details, the seller email from users, and photos in order', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.s2, { description: 'Two years old', photoUrls: ['/p/1', '/p/2', '/p/3'] }));
    const got = await store.get(id);
    assert.equal(got?.sellerId, users.s2);
    assert.equal(got?.sellerEmail, 'test.student2@stanford.edu');
    assert.equal(got?.sellerName, 'Casey P.');
    assert.equal(got?.description, 'Two years old');
    assert.deepEqual(got?.photoUrls, ['/p/1', '/p/2', '/p/3']);
    assert.equal(got?.coverUrl, '/p/1');
    assert.equal(got?.status, 'active');
    assert.equal(got?.soldAt, null);
    assert.equal(await store.get(999999), null);
    await db.close();
  });

  test('create rejects a photo already on another listing, and saves nothing', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student, { photoUrls: ['/p/1'] }));
    await assert.rejects(store.create(listing(users.student, { title: 'Second', photoUrls: ['/p/2', '/p/1'] })), PhotoTakenError);
    assert.deepEqual((await store.listActive({ category: null })).map((l) => l.title), ['IKEA desk, white']);
    assert.equal((await db.query("select 1 from listing_photos where blob_url = '/p/2'")).length, 0);
    await db.close();
  });

  test('update changes the seller-editable fields and photos, nothing else', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student, { photoUrls: ['/p/a', '/p/b'] }));
    await store.setStatus(id, 'sold');
    const before = await store.get(id);
    assert.equal(
      await store.update(id, { title: 'Desk lamp', description: 'New bulb', category: 'other', priceCents: 0, photoUrls: ['/p/b', '/p/c'] }),
      true,
    );
    const after = await store.get(id);
    assert.equal(after?.title, 'Desk lamp');
    assert.equal(after?.description, 'New bulb');
    assert.equal(after?.category, 'other');
    assert.equal(after?.priceCents, 0);
    assert.deepEqual(after?.photoUrls, ['/p/b', '/p/c']);
    assert.equal(after?.status, 'sold');
    assert.equal(after?.sellerId, users.student);
    assert.equal(after?.createdAt.getTime(), before?.createdAt.getTime());
    assert.equal(await store.update(999999, { title: 'x', description: '', category: 'other', priceCents: 0, photoUrls: [] }), false);
    await db.close();
  });

  test("update can't take another listing's photo, and changes nothing if it tries", async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.s2, { photoUrls: ['/p/theirs'] }));
    const { id } = await store.create(listing(users.student, { photoUrls: ['/p/mine'] }));
    await assert.rejects(
      store.update(id, { title: 'Changed', description: '', category: 'other', priceCents: 0, photoUrls: ['/p/theirs'] }),
      PhotoTakenError,
    );
    const after = await store.get(id);
    assert.equal(after?.title, 'IKEA desk, white');
    assert.deepEqual(after?.photoUrls, ['/p/mine']);
    await db.close();
  });

  test('mark as sold sets status and soldAt together; relist clears both', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student));
    const at = new Date('2026-11-17T18:00:00Z');
    assert.equal(await store.setStatus(id, 'sold', at), true);
    assert.equal((await store.get(id))?.soldAt?.toISOString(), at.toISOString());
    assert.deepEqual(await store.listActive({ category: null }), []);
    await store.setStatus(id, 'active');
    const back = await store.get(id);
    assert.equal(back?.status, 'active');
    assert.equal(back?.soldAt, null);
    assert.equal(await store.setStatus(999999, 'sold'), false);
    await db.close();
  });

  test('listBySeller splits active and sold, and only shows that seller', async () => {
    const { db, users, store } = await setup();
    const a = await store.create(listing(users.student, { title: 'Mine, active' }));
    const b = await store.create(listing(users.student, { title: 'Mine, sold' }));
    await store.create(listing(users.s2, { title: 'Not mine' }));
    await store.setStatus(b.id, 'sold');
    assert.deepEqual((await store.listBySeller(users.student, 'active')).map((l) => l.id), [a.id]);
    assert.deepEqual((await store.listBySeller(users.student, 'sold')).map((l) => l.title), ['Mine, sold']);
    assert.deepEqual(await store.listBySeller(users.s3, 'active'), []);
    await db.close();
  });

  test('delete removes the listing and its photo rows and returns the photo URLs', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student, { photoUrls: ['/p/a', '/p/b'] }));
    assert.deepEqual(await store.delete(id), { photoUrls: ['/p/a', '/p/b'] });
    assert.equal(await store.get(id), null);
    assert.equal((await db.query('select 1 from listing_photos')).length, 0);
    assert.equal(await store.delete(id), null);
    await db.close();
  });
});
