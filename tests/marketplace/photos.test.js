// Photo ownership and upload limits (lib/marketplace/photos.ts, limits.js).
// The ownership rule is the one Bruno's review of #34 asked for: a listing can
// only use photos its seller uploaded that aren't on another listing, so no
// student can attach, or later delete, someone else's photo.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { MemoryPhotoStore, PHOTO_PATH } from '../../lib/marketplace/photos.ts';
import { UPLOAD_LIMITS, uploadProblem, isExpired } from '../../lib/marketplace/limits.js';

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
    assert.equal(store.canAttach(url, A, null), true);
  });

  test("student B can't use student A's photo, attached or not", async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.equal(store.canAttach(url, B, null), false);
    await store.attach([url], 10);
    assert.equal(store.canAttach(url, B, null), false);
    assert.equal(store.canAttach(url, B, 11), false);
    assert.equal(store.canAttach(url, B, 10), false);
  });

  test("a photo on one listing can't be moved to another, even by its uploader", async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    await store.attach([url], 10);
    assert.equal(store.canAttach(url, A, 10), true, 'same listing (editing) is fine');
    assert.equal(store.canAttach(url, A, 11), false);
    assert.equal(store.canAttach(url, A, null), false);
  });

  test('isOnListing', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    assert.equal(store.isOnListing(url, 10), false);
    await store.attach([url], 10);
    assert.equal(store.isOnListing(url, 10), true);
    assert.equal(store.isOnListing(url, 11), false);
  });

  test('unknown, foreign and deleted URLs are never attachable', async () => {
    const store = new MemoryPhotoStore();
    const url = await upload(store, A);
    await store.delete(url);
    for (const u of [url, '', 'https://example.com/x.jpg', `${PHOTO_PATH}nope`, 'javascript:alert(1)']) {
      assert.equal(store.canAttach(u, A, null), false, u);
    }
    assert.equal(store.get(url.slice(PHOTO_PATH.length)), null);
    await store.delete('https://example.com/x.jpg'); // ignored
  });
});

describe('upload limits', () => {
  test(`at most ${UPLOAD_LIMITS.perMinute} uploads a minute, per student`, async () => {
    const store = new MemoryPhotoStore();
    for (let i = 0; i < UPLOAD_LIMITS.perMinute; i++) await upload(store, A, plus(i));
    const blocked = await store.put(png(), A, plus(1000));
    assert.equal(blocked.ok, false);
    assert.match(blocked.ok ? '' : blocked.error, /Wait a minute/);
    await upload(store, B, plus(1000)); // other students aren't affected
  });

  test(`at most ${UPLOAD_LIMITS.unattachedMax} photos waiting to be put on a listing`, async () => {
    const store = new MemoryPhotoStore();
    for (let i = 0; i < UPLOAD_LIMITS.unattachedMax; i++) await upload(store, A, plus(i * 61_000));
    const blocked = await store.put(png(), A, plus(UPLOAD_LIMITS.unattachedMax * 61_000));
    assert.equal(blocked.ok, false);
    assert.match(blocked.ok ? '' : blocked.error, /Save the listing/);
  });

  test('unattached photos expire after an hour, and that frees the limit', async () => {
    const store = new MemoryPhotoStore();
    const kept = await upload(store, A);
    await store.attach([kept], 10);
    const stale = await upload(store, A);
    await upload(store, A, plus(UPLOAD_LIMITS.unattachedTtlMs + 1)); // triggers the sweep
    assert.equal(store.get(stale.slice(PHOTO_PATH.length)), null, 'abandoned photo deleted');
    assert.ok(store.get(kept.slice(PHOTO_PATH.length)), 'photo on a listing kept');
  });

  test('uploadProblem: total cap', () => {
    const old = { uploaderId: A, listingId: 1, createdAt: at('2026-01-01T00:00:00Z') };
    const photos = Array.from({ length: UPLOAD_LIMITS.totalMax }, () => old);
    assert.match(uploadProblem(photos, T0) ?? '', /limit of 60 photos/);
    assert.equal(uploadProblem(photos.slice(1), T0), null);
  });

  test('isExpired only applies to unattached photos', () => {
    const old = at('2026-11-17T10:00:00Z');
    assert.equal(isExpired({ uploaderId: A, listingId: null, createdAt: old }, T0), true);
    assert.equal(isExpired({ uploaderId: A, listingId: 3, createdAt: old }, T0), false);
    assert.equal(isExpired({ uploaderId: A, listingId: null, createdAt: plus(-60_000) }, T0), false);
  });
});
