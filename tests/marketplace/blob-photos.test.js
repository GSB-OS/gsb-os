// The Vercel Blob photo store (lib/marketplace/blob-photos.ts) against a fake
// Blob client and a real Postgres (PGlite, in memory). No network.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import { PostgresListingStore } from '../../lib/marketplace/store.ts';
import { BlobPhotoStore, thumbnailUrl, uploaderOf } from '../../lib/marketplace/blob-photos.ts';
import { UPLOAD_LIMITS, PHOTO_BUDGET, PHOTOS_PAUSED } from '../../lib/marketplace/limits.js';

const HOST = 'https://abc123.public.blob.vercel-storage.com';

/** A Blob store in memory, with the same calls as @vercel/blob. */
function fakeBlob(clock) {
  const blobs = new Map();
  return {
    blobs,
    async put(pathname, body, options) {
      assert.equal(options.access, 'public');
      assert.equal(options.addRandomSuffix, false);
      assert.equal(options.cacheControlMaxAge, 365 * 24 * 60 * 60);
      const url = `${HOST}/${pathname}`;
      blobs.set(url, { url, pathname, uploadedAt: clock.now, size: body.size });
      return { url };
    },
    async del(urls) {
      for (const url of [urls].flat()) blobs.delete(url);
    },
    async head(url) {
      const b = blobs.get(url);
      if (!b) throw new Error('BlobNotFoundError');
      return b;
    },
    async list({ prefix }) {
      return { blobs: [...blobs.values()].filter((b) => b.pathname.startsWith(prefix)), hasMore: false };
    },
  };
}

async function setup() {
  const db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db);
  const users = await seedUserIds(db);
  // Starts at the real time: deleteUnattached records removals at the real
  // time (it takes no clock), so a fixed date here fails once it's in the past.
  const clock = { now: new Date() };
  const blob = fakeBlob(clock);
  const photos = new BlobPhotoStore(async () => db, blob);
  const listings = new PostgresListingStore(async () => db);
  const jpeg = { contentType: 'image/webp', bytes: new Uint8Array(1000) };
  const upload = async (userId) => {
    const r = await photos.put(jpeg, userId, clock.now);
    assert.equal(r.ok, true, r.ok ? '' : r.error);
    return r.url;
  };
  const newListing = (sellerId, photoUrls) =>
    listings.create({ sellerId, title: 'Desk', description: '', category: 'furniture', priceCents: 0, photoUrls }, clock.now);
  return { db, users, clock, blob, photos, listings, upload, newListing };
}

describe('uploaderOf: only listing photos in Blob, with the uploader in the path', () => {
  test('reads the uploader id', () => {
    assert.equal(uploaderOf(`${HOST}/listings/42/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp`), 42);
  });
  test('rejects anything else', () => {
    for (const url of [
      '/marketplace/photos/abc',
      'http://abc123.public.blob.vercel-storage.com/listings/42/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp',
      'https://evil.example.com/listings/42/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp',
      `${HOST}/listings/42/../43/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp`,
      `${HOST}/listings/42/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp?x=1`,
      `${HOST}/events/42/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp`,
      'not a url',
    ]) {
      assert.equal(uploaderOf(url), null, url);
    }
  });
});

describe('BlobPhotoStore', () => {
  test('put stores the photo under listings/<uploader>/ and returns its URL', async () => {
    const { db, users, blob, upload } = await setup();
    const url = await upload(users.student);
    assert.equal(uploaderOf(url), users.student);
    assert.equal(blob.blobs.size, 1);
    await db.close();
  });

  test("a student can attach their own photo; another student can't", async () => {
    const { db, users, photos, upload } = await setup();
    const url = await upload(users.student);
    assert.equal(await photos.canAttach(url, users.student, null), true);
    assert.equal(await photos.canAttach(url, users.s2, null), false);
    await db.close();
  });

  test("a photo on one listing can't go on another, but stays fine on its own listing", async () => {
    const { db, users, photos, upload, newListing } = await setup();
    const url = await upload(users.student);
    const { id } = await newListing(users.student, [url]);
    assert.equal(await photos.canAttach(url, users.student, id), true);
    assert.equal(await photos.canAttach(url, users.student, null), false);
    assert.equal(await photos.isOnListing(url, id), true);
    assert.equal(await photos.isOnListing(url, id + 1), false);
    await db.close();
  });

  test("a well-formed URL that isn't in the store can't be attached", async () => {
    const { db, users, photos } = await setup();
    const fake = `${HOST}/listings/${users.student}/0b9c7a52-6a5e-4c5f-9d0e-1f2a3b4c5d6e.webp`;
    assert.equal(await photos.canAttach(fake, users.student, null), false);
    await db.close();
  });

  test('deleteUnattached: only the uploader, only while not on a listing', async () => {
    const { db, users, photos, upload, newListing, blob } = await setup();
    const free = await upload(users.student);
    const used = await upload(users.student);
    await newListing(users.student, [used]);
    assert.equal(await photos.deleteUnattached(free, users.s2), false);
    assert.equal(await photos.deleteUnattached(used, users.student), false);
    assert.equal(await photos.deleteUnattached(free, users.student), true);
    assert.deepEqual([...blob.blobs.keys()], [used]);
    await db.close();
  });

  test(`at most ${UPLOAD_LIMITS.unattachedMax} unsaved photos; removing one frees a slot but not the hourly count`, async () => {
    const { db, users, photos, upload, clock } = await setup();
    const urls = [];
    for (let i = 0; i < UPLOAD_LIMITS.unattachedMax; i++) urls.push(await upload(users.student));
    assert.match((await photos.uploadProblem(users.student, 1000, clock.now)) ?? '', /at a time/);
    await photos.deleteUnattached(urls[0], users.student);
    assert.equal(await photos.uploadProblem(users.student, 1000, clock.now), null);
    await db.close();
  });

  test(`at most ${UPLOAD_LIMITS.perHour} uploads an hour, even if they're removed`, async () => {
    const { db, users, photos, upload, clock } = await setup();
    for (let i = 0; i < UPLOAD_LIMITS.perHour; i++) {
      const url = await upload(users.student);
      await photos.deleteUnattached(url, users.student);
    }
    assert.match((await photos.uploadProblem(users.student, 1000, clock.now)) ?? '', /last hour/);
    await db.close();
  });

  test('expired unsaved photos are deleted; photos on listings stay', async () => {
    const { db, users, photos, upload, newListing, blob, clock } = await setup();
    const unsaved = await upload(users.student);
    const saved = await upload(users.student);
    await newListing(users.student, [saved]);
    clock.now = new Date(clock.now.getTime() + UPLOAD_LIMITS.unattachedTtlMs + 1000);
    assert.equal(await photos.deleteExpiredUnattached(clock.now), 1);
    assert.deepEqual([...blob.blobs.keys()], [saved]);
    assert.ok(!blob.blobs.has(unsaved));
    await db.close();
  });

  test('deleteAllByUploader removes only that student\'s photos (account deletion)', async () => {
    const { db, users, photos, upload, blob } = await setup();
    await upload(users.student);
    await upload(users.student);
    const theirs = await upload(users.s2);
    assert.equal(await photos.deleteAllByUploader(users.student), 2);
    assert.deepEqual([...blob.blobs.keys()], [theirs]);
    await db.close();
  });

  test('delete ignores URLs that are not listing photos', async () => {
    const { db, photos, blob } = await setup();
    let called = false;
    blob.del = async () => void (called = true);
    await photos.delete('https://evil.example.com/x.webp');
    await photos.delete('/marketplace/photos/abc');
    assert.equal(called, false);
    await db.close();
  });

  test('an upload through the route costs two advanced Blob operations: the photo and its thumbnail, no list', async () => {
    const { db, users, photos, blob, clock } = await setup();
    const calls = { list: 0, put: 0 };
    const { list, put } = blob;
    blob.list = async (o) => (calls.list++, list(o));
    blob.put = async (...a) => (calls.put++, put(...a));
    // What POST /marketplace/photos does: check first, then save.
    assert.equal(await photos.uploadProblem(users.student, 1000, clock.now), null);
    const webp = { contentType: 'image/webp', bytes: new Uint8Array(10) };
    assert.equal((await photos.put(webp, users.student, clock.now, webp)).ok, true);
    assert.deepEqual(calls, { list: 0, put: 2 });
    await db.close();
  });

  test("a student's abandoned unsaved photos are deleted on their next upload", async () => {
    const { db, users, photos, upload, newListing, blob, clock } = await setup();
    const abandoned = await upload(users.student);
    const saved = await upload(users.student);
    await newListing(users.student, [saved]);
    clock.now = new Date(clock.now.getTime() + UPLOAD_LIMITS.unattachedTtlMs + 1000);
    const fresh = await upload(users.student);
    assert.ok(!blob.blobs.has(abandoned));
    assert.ok(blob.blobs.has(saved));
    assert.ok(blob.blobs.has(fresh));
    await db.close();
  });
});

describe('site-wide photo budget for the free Vercel plan', () => {
  test(`uploads pause at ${PHOTO_BUDGET.opsPer30Days} Blob operations in 30 days, counting removed ones and thumbnails, then resume`, async () => {
    const { db, users, photos, clock } = await setup();
    // Half the uploads had a thumbnail (2 operations), half didn't (1), and
    // half of them were removed since: all still count.
    const n = Math.ceil(PHOTO_BUDGET.opsPer30Days / 1.5);
    await db.query(
      `insert into listing_photo_uploads (uploader_id, blob_url, uploaded_at, with_thumbnail, removed_at)
       select $1::int, 'https://x.public.blob.vercel-storage.com/listings/' || $1::int || '/u' || n || '.webp', $2::timestamptz,
              n % 2 = 0, case when n % 3 = 0 then $2::timestamptz end
         from generate_series(1, $3::int) n`,
      [users.s2, clock.now, n],
    );
    assert.equal(await photos.uploadProblem(users.student, 1000, clock.now), PHOTOS_PAUSED);
    const r = await photos.put({ contentType: 'image/webp', bytes: new Uint8Array(10) }, users.student, clock.now);
    assert.equal(r.ok, false);
    const in31Days = new Date(clock.now.getTime() + 31 * 86_400_000);
    assert.equal(await photos.uploadProblem(users.student, 1000, in31Days), null, 'older uploads stop counting');
    await db.close();
  });

  test('one operation short of the budget, uploads still work', async () => {
    const { db, users, photos, clock } = await setup();
    await db.query(
      `insert into listing_photo_uploads (uploader_id, blob_url, uploaded_at)
       select $1::int, 'https://x.public.blob.vercel-storage.com/listings/' || $1::int || '/v' || n || '.webp', $2::timestamptz
         from generate_series(1, $3::int) n`,
      [users.s2, clock.now, PHOTO_BUDGET.opsPer30Days - 1],
    );
    assert.equal(await photos.uploadProblem(users.student, 1000, clock.now), null);
    await db.close();
  });

  test(`uploads pause at ${PHOTO_BUDGET.storedMax} photos stored on listings`, async () => {
    const { db, users, photos, clock } = await setup();
    const [{ id }] = await db.query(
      `insert into listings (seller_id, title, category, price_cents) values ($1, 'Desk', 'other', 0) returning id`,
      [users.s2],
    );
    // listing_photos allows positions 0-4, so spread them over listings.
    await db.query(
      `with ls as (
         insert into listings (seller_id, title, category, price_cents, created_at)
         select $1, 'Old', 'other', 0, $2::timestamptz - interval '90 days' from generate_series(1, $3::int / 5)
         returning id)
       insert into listing_photos (listing_id, blob_url, position)
       select ls.id, 'https://x.public.blob.vercel-storage.com/s' || ls.id || '-' || n, n from ls, generate_series(0, 4) n`,
      [users.s2, clock.now, PHOTO_BUDGET.storedMax],
    );
    assert.ok(id);
    assert.equal(await photos.uploadProblem(users.student, 1000, clock.now), PHOTOS_PAUSED);
    await db.close();
  });
});

describe('grid thumbnails (free-plan data transfer)', () => {
  const webp = (n = 10) => ({ contentType: 'image/webp', bytes: new Uint8Array(n) });

  test('thumbnailUrl: same name under thumbs/, only for listing photos in Blob', () => {
    const url = `${HOST}/listings/12/0f0e1d2c-3b4a-4596-8778-695a4b3c2d1e.webp`;
    assert.equal(thumbnailUrl(url), `${HOST}/thumbs/12/0f0e1d2c-3b4a-4596-8778-695a4b3c2d1e.webp`);
    assert.equal(thumbnailUrl('/marketplace/photos/abc'), null);
    assert.equal(thumbnailUrl(`${HOST}/thumbs/12/0f0e1d2c-3b4a-4596-8778-695a4b3c2d1e.webp`), null);
  });

  test('put saves the thumbnail next to the photo; a thumbnail is never attachable', async () => {
    const { db, users, photos, blob, clock } = await setup();
    const { url } = await photos.put(webp(1000), users.student, clock.now, webp(30));
    const thumb = thumbnailUrl(url);
    assert.equal(blob.blobs.get(thumb).size, 30);
    assert.equal(uploaderOf(thumb), null);
    assert.equal(await photos.canAttach(thumb, users.student, null), false);
    await db.close();
  });

  test("a thumbnail of a different type, or one that fails to upload, is skipped and the photo is still saved", async () => {
    const { db, users, photos, blob, clock } = await setup();
    const a = await photos.put(webp(), users.student, clock.now, { contentType: 'image/jpeg', bytes: new Uint8Array(5) });
    assert.equal(a.ok, true);
    assert.ok(!blob.blobs.has(thumbnailUrl(a.url)));
    const put = blob.put;
    blob.put = async (pathname, ...rest) => {
      if (pathname.startsWith('thumbs/')) throw new Error('network');
      return put(pathname, ...rest);
    };
    const b = await photos.put(webp(), users.student, clock.now, webp());
    assert.equal(b.ok, true);
    assert.ok(blob.blobs.has(b.url));
    await db.close();
  });

  test("thumbnails don't count toward a student's upload limits", async () => {
    const { db, users, photos, clock } = await setup();
    for (let i = 0; i < UPLOAD_LIMITS.unattachedMax - 1; i++) await photos.put(webp(), users.student, clock.now, webp());
    assert.equal(await photos.uploadProblem(users.student, 1000, clock.now), null);
    await db.close();
  });

  test('every way a photo is deleted also deletes its thumbnail', async () => {
    const { db, users, photos, blob, clock, newListing } = await setup();
    const up = async () => (await photos.put(webp(), users.student, clock.now, webp())).url;
    const has = (url) => blob.blobs.has(thumbnailUrl(url));

    const removed = await up();
    assert.equal(await photos.deleteUnattached(removed, users.student), true);
    assert.equal(has(removed), false);

    const onListing = await up();
    await newListing(users.student, [onListing]);
    await photos.delete(onListing);
    assert.equal(has(onListing), false);

    const abandoned = await up();
    clock.now = new Date(clock.now.getTime() + UPLOAD_LIMITS.unattachedTtlMs + 1000);
    await photos.uploadProblem(users.student, 1000, clock.now);
    assert.equal(has(abandoned), false);

    const kept = await up();
    await photos.deleteAllByUploader(users.student);
    assert.equal(has(kept), false);
    assert.equal([...blob.blobs.keys()].filter((u) => u.includes('/thumbs/')).length, 0);
    await db.close();
  });
});

describe('upload log (listing_photo_uploads)', () => {
  const webp = () => ({ contentType: 'image/webp', bytes: new Uint8Array(10) });

  test('the log records whether a thumbnail was stored (it costs an extra operation)', async () => {
    const { db, users, photos, clock } = await setup();
    const cover = await photos.put(webp(), users.student, clock.now, webp());
    const other = await photos.put(webp(), users.student, clock.now);
    const rows = await db.query('select blob_url, with_thumbnail from listing_photo_uploads order by id');
    assert.deepEqual(rows.map((r) => [r.blob_url, r.with_thumbnail]), [[cover.url, true], [other.url, false]]);
    await db.close();
  });

  test('every upload is logged; removing marks it but still counts toward the hourly limit', async () => {
    const { db, users, photos, clock } = await setup();
    const { url } = await photos.put(webp(), users.student, clock.now, webp());
    const [row] = await db.query('select uploader_id, removed_at from listing_photo_uploads where blob_url = $1', [url]);
    assert.equal(row.uploader_id, users.student);
    assert.equal(row.removed_at, null);
    assert.equal(await photos.deleteUnattached(url, users.student), true);
    const [after] = await db.query('select removed_at from listing_photo_uploads where blob_url = $1', [url]);
    assert.ok(after.removed_at);
    assert.equal(await photos.canAttach(url, users.student, null), false, 'a removed photo cannot be attached');
    await db.close();
  });

  test('a photo on a listing from before the log can still be kept when editing', async () => {
    const { db, users, photos, listings } = await setup();
    const old = `${HOST}/listings/${users.student}/0f0e1d2c-3b4a-4596-8778-695a4b3c2d1e.webp`;
    const { id } = await listings.create({ sellerId: users.student, title: 'Desk', description: '', category: 'furniture', priceCents: 0, photoUrls: [old] });
    assert.equal(await photos.canAttach(old, users.student, id), true);
    assert.equal(await photos.canAttach(old, users.student, null), false);
    assert.equal(await photos.canAttach(old, users.s2, id), false);
    await db.close();
  });

  test('if logging fails, the uploaded photo is deleted again', async () => {
    const { db, users, blob, clock } = await setup();
    const photos = new BlobPhotoStore(async () => ({
      ...db,
      query: async (sql, params) => {
        if (/insert into listing_photo_uploads/.test(sql)) throw new Error('db down');
        return db.query(sql, params);
      },
    }), blob);
    await assert.rejects(photos.put(webp(), users.student, clock.now));
    assert.equal([...blob.blobs.keys()].filter((u) => u.includes('/listings/')).length, 0);
    await db.close();
  });

  test('account deletion also removes photos from before the log (found by listing their folder)', async () => {
    const { db, users, photos, blob, clock } = await setup();
    const old = `${HOST}/listings/${users.student}/11111111-2222-4333-8444-555555555555.webp`;
    blob.blobs.set(old, { url: old, pathname: `listings/${users.student}/11111111-2222-4333-8444-555555555555.webp`, uploadedAt: clock.now, size: 1 });
    const { url } = await photos.put(webp(), users.student, clock.now);
    assert.equal(await photos.deleteAllByUploader(users.student), 2);
    assert.ok(!blob.blobs.has(old) && !blob.blobs.has(url));
    await db.close();
  });
});

describe('photos per listing from the upload log', () => {
  test('5 until half the monthly operations are used, then 2; back to 5 as uploads age out', async () => {
    const { db, users, photos, clock } = await setup();
    assert.equal(await photos.photosPerListing(clock.now), 5);
    await db.query(
      `insert into listing_photo_uploads (uploader_id, blob_url, uploaded_at)
       select $1::int, 'https://x.public.blob.vercel-storage.com/listings/' || $1::int || '/w' || n || '.webp', $2::timestamptz
         from generate_series(1, $3::int) n`,
      [users.s2, clock.now, PHOTO_BUDGET.reducedFrom],
    );
    assert.equal(await photos.photosPerListing(clock.now), PHOTO_BUDGET.reducedPhotosMax);
    assert.equal(await photos.photosPerListing(new Date(clock.now.getTime() + 31 * 86_400_000)), 5);
    await db.close();
  });

  test('an upload without a thumbnail costs one operation in the budget', async () => {
    const { db, users, photos, clock } = await setup();
    await photos.put({ contentType: 'image/webp', bytes: new Uint8Array(10) }, users.student, clock.now);
    const [{ ops }] = await db.query('select sum(1 + with_thumbnail::int)::int as ops from listing_photo_uploads');
    assert.equal(ops, 1);
    await db.close();
  });
});
