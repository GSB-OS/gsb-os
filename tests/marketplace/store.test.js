// The Marketplace migration and the Postgres listing store, against a real
// Postgres (PGlite, in memory). Never touches .data/ or a DATABASE_URL database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import { PostgresListingStore, PhotoTakenError, ListingLimitError, GRID_PAGE_SIZE, PRICE_HISTORY_MAX } from '../../lib/marketplace/store.ts';
import { LISTING_LIMITS, listingLimitProblem } from '../../lib/marketplace/limits.js';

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
  test('creates listings, listing_photos, listing_price_changes and listing_photo_uploads', async () => {
    const { db } = await setup();
    const tables = await db.query(
      "select table_name from information_schema.tables where table_name like 'listing%' order by 1",
    );
    assert.deepEqual(tables.map((t) => t.table_name), ['listing_photo_uploads', 'listing_photos', 'listing_price_changes', 'listings']);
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

    const { listings: grid, next } = await store.listActive({ category: null });
    assert.equal(next, null);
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
    assert.deepEqual((await store.listActive({ category: 'books' })).listings.map((l) => l.title), ['Book']);
    assert.deepEqual((await store.listActive({ category: 'tickets' })).listings, []);
    await db.close();
  });

  test('search matches title or description, any case, and treats % and _ as text', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student, { title: 'IKEA desk, white' }));
    await store.create(listing(users.student, { title: 'Lamp', description: 'Matches the ikea DESK' }));
    await store.create(listing(users.student, { title: 'Chair', category: 'furniture' }));
    await store.create(listing(users.student, { title: '50% off textbook', category: 'books' }));
    const titles = async (opts) => (await store.listActive({ category: null, ...opts })).listings.map((l) => l.title).sort();
    assert.deepEqual(await titles({ query: 'ikea desk' }), ['IKEA desk, white', 'Lamp']);
    assert.deepEqual(await titles({ query: 'ikea', category: 'books' }), []);
    assert.deepEqual(await titles({ query: '50%' }), ['50% off textbook']);
    assert.deepEqual(await titles({ query: '%' }), ['50% off textbook']);
    assert.deepEqual(await titles({ query: '_' }), []);
    assert.equal((await titles({ query: null })).length, 4);
    assert.equal((await store.listActive({ category: null, query: 'ikea desk' })).total, 2);
    assert.equal((await store.listActive({ category: 'books' })).total, 1);
    await db.close();
  });

  test('stats count active, new this week, free and distinct sellers, not sold listings', async () => {
    const { db, users, store } = await setup();
    const now = new Date();
    const old = await store.create(listing(users.student, { title: 'Old' }));
    await db.query("update listings set created_at = now() - interval '8 days' where id = $1", [old.id]);
    await store.create(listing(users.student, { title: 'Free lamp', priceCents: 0 }));
    await store.create(listing(users.s2, { title: 'Book', category: 'books' }));
    const sold = await store.create(listing(users.s2, { title: 'Sold', priceCents: 0 }));
    await store.setStatus(sold.id, 'sold');
    assert.deepEqual(await store.stats(now), { active: 3, newThisWeek: 2, free: 1, sellers: 2 });
    await db.close();
  });

  test(`the grid pages ${GRID_PAGE_SIZE} at a time, and the cursor walks every listing once (SA-32)`, async () => {
    const { db, users, store } = await setup();
    const total = GRID_PAGE_SIZE * 2 + 5;
    // Several listings share each timestamp, to check the id tie-break.
    await db.query(
      `insert into listings (seller_id, title, category, price_cents, created_at)
       select $1, 'Item ' || n, 'other', 0, timestamptz '2026-11-17 12:00:00.123456+00' + (n / 3) * interval '1 microsecond'
         from generate_series(1, ${total}) as n`,
      [users.student],
    );
    const seen = [];
    let before = null;
    let pages = 0;
    do {
      const page = await store.listActive({ category: null, before });
      assert.ok(page.listings.length <= GRID_PAGE_SIZE);
      seen.push(...page.listings.map((l) => l.title));
      before = page.next;
      pages++;
    } while (before);
    assert.equal(pages, 3);
    assert.equal(seen.length, total);
    assert.equal(new Set(seen).size, total, 'no listing is shown twice');
    assert.equal(seen[0], `Item ${total}`, 'newest first');
    await db.close();
  });

  test('a malformed cursor shows the first page', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student));
    for (const before of ["2026-11-17'; drop table listings;--_1", 'abc', '2026-13-45T99:99:99.000000Z_1', '']) {
      assert.equal((await store.listActive({ category: null, before })).listings.length, 1);
    }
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
    assert.deepEqual((await store.listActive({ category: null })).listings.map((l) => l.title), ['IKEA desk, white']);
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
    assert.deepEqual((await store.listActive({ category: null })).listings, []);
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

describe('listing limits (security audit SA-32)', () => {
  test(`at most ${LISTING_LIMITS.activeMax} listings for sale per student; selling one frees a slot`, async () => {
    const { db, users, store } = await setup();
    const ids = [];
    for (let i = 0; i < LISTING_LIMITS.activeMax; i++) {
      // Created over several days, so the per-day limit isn't what stops it.
      const day = new Date(Date.UTC(2026, 10, 1 + i));
      ids.push((await store.create(listing(users.student, { title: `Item ${i}` }), day)).id);
    }
    const later = new Date(Date.UTC(2026, 10, 30));
    await assert.rejects(store.create(listing(users.student, { title: 'One more' }), later), ListingLimitError);
    await store.create(listing(users.s2, { title: 'Someone else' }), later); // other students still can

    await store.setStatus(ids[0], 'sold', later);
    await store.create(listing(users.student, { title: 'One more' }), later);
    // Back at the cap, so the sold one can't be relisted.
    await assert.rejects(store.setStatus(ids[0], 'active', later), ListingLimitError);
    assert.equal((await store.get(ids[0]))?.status, 'sold');
    await db.close();
  });

  test('relisting is fine under the cap, and setting active on an active listing is never blocked', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student));
    await store.setStatus(id, 'sold');
    assert.equal(await store.setStatus(id, 'active'), true);
    assert.equal(await store.setStatus(999999, 'active'), false);
    await db.close();
  });

  test(`at most ${LISTING_LIMITS.createPerDay} new listings a day, even if they're sold right away`, async () => {
    const { db, users, store } = await setup();
    const now = new Date();
    for (let i = 0; i < LISTING_LIMITS.createPerDay; i++) {
      const { id } = await store.create(listing(users.student, { title: `Item ${i}` }), now);
      await store.setStatus(id, 'sold', now);
    }
    await assert.rejects(store.create(listing(users.student), now), (e) => e instanceof ListingLimitError && /today/.test(e.message));
    const tomorrow = new Date(now.getTime() + 25 * 60 * 60 * 1000);
    await store.create(listing(users.student), tomorrow);
    await db.close();
  });

  test('a refused listing saves nothing, photos included', async () => {
    const { db, users, store } = await setup();
    const now = new Date();
    for (let i = 0; i < LISTING_LIMITS.createPerDay; i++) await store.create(listing(users.student), now);
    await assert.rejects(store.create(listing(users.student, { photoUrls: ['/p/x'] }), now), ListingLimitError);
    assert.equal((await db.query("select 1 from listing_photos where blob_url = '/p/x'")).length, 0);
    await db.close();
  });

  test('listingLimitProblem', () => {
    const now = new Date('2026-11-17T12:00:00Z');
    const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000);
    assert.equal(listingLimitProblem({ active: 0, createdTimes: [] }, now), null);
    assert.match(listingLimitProblem({ active: LISTING_LIMITS.activeMax, createdTimes: [] }, now) ?? '', /for sale/);
    const ten = Array.from({ length: LISTING_LIMITS.createPerDay }, () => hoursAgo(1));
    assert.match(listingLimitProblem({ active: 0, createdTimes: ten }, now) ?? '', /today/);
    const old = Array.from({ length: LISTING_LIMITS.createPerDay }, () => hoursAgo(25));
    assert.equal(listingLimitProblem({ active: 0, createdTimes: old }, now), null);
  });
});

describe('photo retention: sold listings lose their photos after 15 days', () => {
  test('removeOldSoldPhotos takes only photos of listings sold more than 15 days ago', async () => {
    const { db, users, store } = await setup();
    const now = new Date('2026-12-20T12:00:00Z');
    const daysAgo = (d) => new Date(now.getTime() - d * 86_400_000);
    const old = await store.create(listing(users.student, { title: 'Sold 16 days ago', photoUrls: ['/p/old1', '/p/old2'] }));
    const recent = await store.create(listing(users.student, { title: 'Sold 14 days ago', photoUrls: ['/p/recent'] }));
    const active = await store.create(listing(users.s2, { title: 'For sale, posted long ago', photoUrls: ['/p/active'] }));
    await db.query("update listings set created_at = now() - interval '60 days' where id = $1", [active.id]);
    await store.setStatus(old.id, 'sold', daysAgo(16));
    await store.setStatus(recent.id, 'sold', daysAgo(14));

    assert.deepEqual((await store.removeOldSoldPhotos(now)).sort(), ['/p/old1', '/p/old2']);
    assert.deepEqual((await store.get(old.id))?.photoUrls, [], 'the listing stays, without photos');
    assert.equal((await store.get(old.id))?.title, 'Sold 16 days ago');
    assert.deepEqual((await store.get(recent.id))?.photoUrls, ['/p/recent']);
    assert.deepEqual((await store.get(active.id))?.photoUrls, ['/p/active']);
    assert.deepEqual(await store.removeOldSoldPhotos(now), [], 'nothing left to remove');
    await db.close();
  });

  test('relisting before the 15 days are up keeps the photos', async () => {
    const { db, users, store } = await setup();
    const now = new Date('2026-12-20T12:00:00Z');
    const { id } = await store.create(listing(users.student, { photoUrls: ['/p/a'] }));
    await store.setStatus(id, 'sold', new Date(now.getTime() - 20 * 86_400_000));
    await store.setStatus(id, 'active', now);
    assert.deepEqual(await store.removeOldSoldPhotos(now), []);
    await db.close();
  });

  test('cleanUpOldPhotos deletes the files of the removed photos', async () => {
    const { db, users, store } = await setup();
    const { cleanUpOldPhotos } = await import('../../lib/marketplace/cleanup.ts');
    const now = new Date('2026-12-20T12:00:00Z');
    const { id } = await store.create(listing(users.student, { photoUrls: ['/p/x', '/p/y'] }));
    await store.setStatus(id, 'sold', new Date(now.getTime() - 16 * 86_400_000));
    const deleted = [];
    const count = await cleanUpOldPhotos(now, { listings: store, photos: { delete: async (url) => void deleted.push(url), deleteExpiredUnattached: async () => 0 } });
    assert.equal(count, 2);
    assert.deepEqual(deleted.sort(), ['/p/x', '/p/y']);
    await db.close();
  });
});

describe('grid sorting, category counts and photo counts', () => {
  test('sorts by price both ways, with paging that skips nothing', async () => {
    const { db, users, store } = await setup();
    const prices = [500, 0, 2500, 500, 10000, 1200];
    for (const [i, priceCents] of prices.entries()) {
      await store.create(listing(i % 2 ? users.s2 : users.s3, { title: `Item ${i}`, priceCents }));
    }
    const all = async (sort) => {
      const seen = [];
      let before = null;
      do {
        const page = await store.listActive({ category: null, sort, before, limit: 2 });
        seen.push(...page.listings.map((l) => l.priceCents));
        before = page.next;
      } while (before);
      return seen;
    };
    assert.deepEqual(await all('price-low'), [0, 500, 500, 1200, 2500, 10000]);
    assert.deepEqual(await all('price-high'), [10000, 2500, 1200, 500, 500, 0]);
    assert.equal((await all('newest')).length, prices.length);
    await db.close();
  });

  test('a malformed price cursor means the first page', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student, { priceCents: 100 }));
    const page = await store.listActive({ category: null, sort: 'price-low', before: 'p1x_2' });
    assert.equal(page.listings.length, 1);
    await db.close();
  });

  test('categoryCounts counts active listings per category, matching the search', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student, { title: 'Oak desk', category: 'furniture' }));
    await store.create(listing(users.s2, { title: 'Desk lamp', category: 'electronics' }));
    const { id } = await store.create(listing(users.s3, { title: 'Bookshelf', category: 'furniture' }));
    await store.setStatus(id, 'sold');
    const counts = await store.categoryCounts();
    assert.equal(counts.furniture, 1);
    assert.equal(counts.electronics, 1);
    assert.equal(counts.books, 0);
    const desks = await store.categoryCounts('desk');
    assert.deepEqual([desks.furniture, desks.electronics], [1, 1]);
    assert.equal((await store.categoryCounts('lamp')).furniture, 0);
    await db.close();
  });

  test('cards carry how many photos the listing has', async () => {
    const { db, users, store } = await setup();
    await store.create(listing(users.student, { photoUrls: ['/p/1', '/p/2', '/p/3'] }));
    await store.create(listing(users.s2, { photoUrls: [] }));
    const counts = (await store.listActive({ category: null })).listings.map((l) => l.photoCount).sort();
    assert.deepEqual(counts, [0, 3]);
    await db.close();
  });
});

describe('past prices', () => {
  const at = (s) => new Date(s);

  test('a new listing starts with its first price, dated', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student, { priceCents: 6000 }), at('2026-11-20T18:00:00Z'));
    assert.deepEqual((await store.get(id)).priceHistory, [{ priceCents: 6000, at: at('2026-11-20T18:00:00Z') }]);
    await db.close();
  });

  test('records each price change, and not edits that keep the price', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student, { priceCents: 6000 }), at('2026-11-20T18:00:00Z'));
    const edit = (priceCents, when) => store.update(id, { ...listing(users.student, { priceCents }), photoUrls: [] }, at(when));
    await edit(5000, '2026-11-22T18:00:00Z');
    await edit(5000, '2026-11-23T18:00:00Z');
    await edit(5500, '2026-11-24T18:00:00Z');
    assert.deepEqual(
      (await store.get(id)).priceHistory.map((p) => [p.priceCents, p.at.toISOString()]),
      [
        [6000, '2026-11-20T18:00:00.000Z'],
        [5000, '2026-11-22T18:00:00.000Z'],
        [5500, '2026-11-24T18:00:00.000Z'],
      ],
    );
    await db.close();
  });

  test('a listing from before price history keeps its old price, undated', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student, { priceCents: 6000 }));
    await db.query('delete from listing_price_changes where listing_id = $1', [id]);
    assert.deepEqual((await store.get(id)).priceHistory, [{ priceCents: 6000, at: null }]);
    await store.update(id, { ...listing(users.student, { priceCents: 4000 }), photoUrls: [] }, at('2026-11-25T18:00:00Z'));
    assert.deepEqual((await store.get(id)).priceHistory, [
      { priceCents: 6000, at: null },
      { priceCents: 4000, at: at('2026-11-25T18:00:00Z') },
    ]);
    await db.close();
  });

  test(`keeps at most ${PRICE_HISTORY_MAX} prices, the newest`, async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student, { priceCents: 100 }));
    for (let i = 1; i <= PRICE_HISTORY_MAX + 5; i++) {
      await store.update(id, { ...listing(users.student, { priceCents: 100 + i }), photoUrls: [] });
    }
    const history = (await store.get(id)).priceHistory;
    assert.equal(history.length, PRICE_HISTORY_MAX);
    assert.equal(history.at(-1).priceCents, 100 + PRICE_HISTORY_MAX + 5);
    await db.close();
  });

  test('deleting the listing deletes its past prices', async () => {
    const { db, users, store } = await setup();
    const { id } = await store.create(listing(users.student));
    await store.update(id, { ...listing(users.student, { priceCents: 1 }), photoUrls: [] });
    await store.delete(id);
    const [{ n }] = await db.query('select count(*)::int as n from listing_price_changes');
    assert.equal(n, 0);
    await db.close();
  });
});
