// Photo ownership and upload limits (lib/marketplace/photos.ts, limits.js).
// The ownership rule is the one Bruno's review of #34 asked for: a listing can
// only use photos its seller uploaded that aren't on another listing, so no
// student can attach, or later delete, someone else's photo.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { MemoryPhotoStore, PHOTO_PATH, MEMORY_MAX_BYTES_PER_STUDENT, UPLOADS_IN_FLIGHT_MAX } from '../../lib/marketplace/photos.ts';
import { UPLOAD_LIMITS, uploadProblem, recentUploads, isExpired } from '../../lib/marketplace/limits.js';

const A = 1;
const B = 2;
const png = (n = 3) => ({ contentType: 'image/png', bytes: new Uint8Array(n) });
const at = (iso) => new Date(iso);
const T0 = at('2026-11-17T12:00:00Z');
const plus = (ms) => new Date(T0.getTime() + ms);

async function upload(store, user, now = T0) {
  const r = await store.put(png(), user, now);
  assert.equal(r.ok, true, r.ok ? '' : r.error);
  return r.url;
}

describe('photo ownership', () => {
  test('a student can attach their own new photo', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.ok(url.startsWith(PHOTO_PATH));
    assert.equal(await store.canAttach(url, A, null), true);
  });

  test("student B can't use student A's photo, attached or not", async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.equal(await store.canAttach(url, B, null), false);
    await store.attach([url], 10, A);
    assert.equal(await store.canAttach(url, B, null), false);
    assert.equal(await store.canAttach(url, B, 11), false);
    assert.equal(await store.canAttach(url, B, 10), false);
  });

  test("a photo on one listing can't be moved to another, even by its uploader", async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    await store.attach([url], 10, A);
    assert.equal(await store.canAttach(url, A, 10), true, 'same listing (editing) is fine');
    assert.equal(await store.canAttach(url, A, 11), false);
    assert.equal(await store.canAttach(url, A, null), false);
  });

  test('isOnListing', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.equal(await store.isOnListing(url, 10), false);
    await store.attach([url], 10, A);
    assert.equal(await store.isOnListing(url, 10), true);
    assert.equal(await store.isOnListing(url, 11), false);
  });

  test('unknown, foreign and deleted URLs are never attachable', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    await store.delete(url);
    for (const u of [url, '', 'https://example.com/x.jpg', `${PHOTO_PATH}nope`, 'javascript:alert(1)']) {
      assert.equal(await store.canAttach(u, A, null), false, u);
    }
    assert.equal(store.get(url.slice(PHOTO_PATH.length)), null);
    await store.delete('https://example.com/x.jpg'); // ignored
  });
});

describe('attach is all or nothing (review of #34: double-submit race)', () => {
  test('two submissions racing for the same photo: only the first gets it', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    // Both forms passed canAttach before either listing was saved.
    assert.equal(await store.canAttach(url, A, null), true);
    assert.equal(await store.attach([url], 10, A), true);
    assert.equal(await store.attach([url], 11, A), false);
    assert.equal(await store.isOnListing(url, 10), true);
    assert.equal(await store.isOnListing(url, 11), false);
  });

  test('if one photo in the batch is taken, none are claimed', async () => {
    const store = new MemoryPhotoStore();
    const free = await upload(store, A);
    const taken = await upload(store, A);
    await store.attach([taken], 10, A);
    assert.equal(await store.attach([free, taken], 11, A), false);
    assert.equal(await store.isOnListing(free, 11), false);
    assert.equal(await store.canAttach(free, A, null), true, 'still free for the next try');
  });

  test("attach re-checks the uploader, so B can't claim A's photo", async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.equal(await store.attach([url], 10, B), false);
    assert.equal(await store.isOnListing(url, 10), false);
  });

  test('re-attaching photos already on the same listing is fine (editing)', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    await store.attach([url], 10, A);
    assert.equal(await store.attach([url], 10, A), true);
  });
});

describe('in-memory size cap per student (review of #34)', () => {
  test('one student can keep at most 25 MB, so they can\'t use up everyone\'s share (SA-31)', async () => {
    assert.equal(MEMORY_MAX_BYTES_PER_STUDENT, 25 * 1024 * 1024);
    const store = new MemoryPhotoStore();
    const big = () => ({ contentType: 'image/jpeg', bytes: new Uint8Array(5 * 1024 * 1024) });
    const urls = [];
    for (let i = 0; i < 5; i++) {
      const r = await store.put(big(), A, plus(i * 60_000));
      assert.equal(r.ok, true);
      urls.push(r.url);
      await store.attach([r.url], 100 + i, A); // on listings, so the unattached cap isn't what stops it
    }
    const blocked = await store.put(big(), A, plus(5 * 60_000));
    assert.equal(blocked.ok, false);
    assert.match(blocked.ok ? '' : blocked.error, /all the space this preview allows/);
    assert.equal((await store.put(big(), B, plus(5 * 60_000))).ok, true, 'other students still can');
  });
});

describe('upload limits (security audit SA-08)', () => {
  const MIN = 60_000;

  test(`at most ${UPLOAD_LIMITS.unattachedMax} photos waiting to be put on a listing; Remove frees a slot`, async () => {
    const store = new MemoryPhotoStore();
    const urls = [];
    for (let i = 0; i < UPLOAD_LIMITS.unattachedMax; i++) urls.push(await upload(store, A, plus(i * MIN)));
    const blocked = await store.put(png(), A, plus(10 * MIN));
    assert.equal(blocked.ok, false);
    assert.match(blocked.ok ? '' : blocked.error, /Add up to 5 photos at a time/);
    assert.equal(await store.deleteUnattached(urls[0], A), true);
    await upload(store, A, plus(11 * MIN));
  });

  test('attaching photos to a listing frees the unattached limit', async () => {
    const store = new MemoryPhotoStore();
    const urls = [];
    for (let i = 0; i < 5; i++) urls.push(await upload(store, A, plus(i * MIN)));
    await store.attach(urls, 10, A);
    await upload(store, A, plus(6 * MIN));
  });

  test(`at most ${UPLOAD_LIMITS.perHour} uploads an hour, and deleting doesn't reset the count`, async () => {
    const store = new MemoryPhotoStore();
    for (let i = 0; i < UPLOAD_LIMITS.perHour; i++) {
      const url = await upload(store, A, plus(i * MIN));
      await store.deleteUnattached(url, A); // upload then remove, over and over
    }
    const blocked = await store.put(png(), A, plus(30 * MIN));
    assert.equal(blocked.ok, false);
    assert.match(blocked.ok ? '' : blocked.error, /20 photos in the last hour/);
    await upload(store, B, plus(30 * MIN)); // other students aren't affected
    await upload(store, A, plus(61 * MIN)); // the oldest upload has left the hour
  });

  test("deleteUnattached only works for the uploader, and never on a listing's photo", async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.equal(await store.deleteUnattached(url, B), false);
    await store.attach([url], 10, A);
    assert.equal(await store.deleteUnattached(url, A), false);
    assert.ok(store.get(url.slice(PHOTO_PATH.length)), 'still there');
  });

  test('unattached photos expire after an hour; photos on a listing stay', async () => {
    const store = new MemoryPhotoStore();
    const kept = await upload(store, A);
    await store.attach([kept], 10, A);
    const stale = await upload(store, A);
    await upload(store, A, plus(UPLOAD_LIMITS.unattachedTtlMs + 1)); // triggers the sweep
    assert.equal(store.get(stale.slice(PHOTO_PATH.length)), null, 'abandoned photo deleted');
    assert.ok(store.get(kept.slice(PHOTO_PATH.length)), 'photo on a listing kept');
  });

  test('uploadProblem: total cap', () => {
    const old = { uploaderId: A, listingId: 1, createdAt: at('2026-01-01T00:00:00Z') };
    const photos = Array.from({ length: UPLOAD_LIMITS.totalMax }, () => old);
    assert.match(uploadProblem({ uploadTimes: [], photos }, T0) ?? '', /limit of 60 photos/);
    assert.equal(uploadProblem({ uploadTimes: [], photos: photos.slice(1) }, T0), null);
  });

  test('recentUploads keeps only the last hour', () => {
    assert.deepEqual(recentUploads([plus(-61 * MIN), plus(-59 * MIN)], T0), [plus(-59 * MIN)]);
  });

  test('isExpired only applies to unattached photos', () => {
    const old = at('2026-11-17T10:00:00Z');
    assert.equal(isExpired({ uploaderId: A, listingId: null, createdAt: old }, T0), true);
    assert.equal(isExpired({ uploaderId: A, listingId: 3, createdAt: old }, T0), false);
    assert.equal(isExpired({ uploaderId: A, listingId: null, createdAt: plus(-60_000) }, T0), false);
  });
});

describe('checks before the upload is read (security audit SA-31)', () => {
  test('uploadProblem refuses an over-limit student without needing the photo', async () => {
    const store = new MemoryPhotoStore();
    for (let i = 0; i < UPLOAD_LIMITS.unattachedMax; i++) assert.equal((await store.put(png(), A, plus(i))).ok, true);
    assert.match(await store.uploadProblem(A, 3, plus(10)) ?? '', /at a time/);
    assert.equal(await store.uploadProblem(B, 3, plus(10)), null);
  });

  test('uploadProblem counts the declared size against the student quota', async () => {
    const store = new MemoryPhotoStore();
    assert.equal(await store.uploadProblem(A, MEMORY_MAX_BYTES_PER_STUDENT, T0), null);
    assert.match(await store.uploadProblem(A, MEMORY_MAX_BYTES_PER_STUDENT + 1, T0) ?? '', /all the space/);
  });

  test(`at most ${UPLOADS_IN_FLIGHT_MAX} uploads in progress per student; finishing frees a slot`, () => {
    const store = new MemoryPhotoStore();
    const started = [];
    for (let i = 0; i < UPLOADS_IN_FLIGHT_MAX; i++) {
      const u = store.beginUpload(A);
      assert.equal(u.ok, true);
      started.push(u);
    }
    const third = store.beginUpload(A);
    assert.equal(third.ok, false);
    assert.equal(store.beginUpload(B).ok, true, 'other students still can');
    started[0].done();
    started[0].done(); // calling done twice frees only one slot
    assert.equal(store.beginUpload(A).ok, true);
    assert.equal(store.beginUpload(A).ok, false);
  });
});

describe('photos per listing (adaptive cap for the free plan)', () => {
  test('5 normally; 2 once half the monthly budget is used', async () => {
    const { photosPerListing, PHOTO_BUDGET } = await import('../../lib/marketplace/limits.js');
    assert.equal(photosPerListing(0, 5), 5);
    assert.equal(photosPerListing(PHOTO_BUDGET.reducedFrom - 1, 5), 5);
    assert.equal(photosPerListing(PHOTO_BUDGET.reducedFrom, 5), PHOTO_BUDGET.reducedPhotosMax);
    assert.equal(PHOTO_BUDGET.reducedPhotosMax, 2, 'at least 2 photos per listing, always');
    assert.ok(PHOTO_BUDGET.reducedFrom * 2 <= PHOTO_BUDGET.opsPer30Days, 'reduced from half the budget or less');
  });

  test('a busy month still fits about 800 two-photo listings', async () => {
    const { PHOTO_BUDGET } = await import('../../lib/marketplace/limits.js');
    // Worst case before the cut: 900 operations on 5-photo listings (180 listings),
    // then 2 operations per 2-photo listing until the pause.
    const listings = Math.floor(PHOTO_BUDGET.reducedFrom / 5) + Math.floor((PHOTO_BUDGET.opsPer30Days - PHOTO_BUDGET.reducedFrom) / 2);
    assert.ok(listings >= 600, `${listings}`);
    assert.ok(PHOTO_BUDGET.opsPer30Days / 2 >= 800 + 100, 'all 2-photo: 900 listings');
  });

  test('the placeholder store always allows the full 5', async () => {
    assert.equal(await new MemoryPhotoStore().photosPerListing(), 5);
  });
});
