// The pure parts of photo shrinking (lib/marketplace/compress.ts). The
// canvas part runs only in the browser.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fitWithin, renamed, PHOTO_MAX_EDGE } from '../../lib/marketplace/compress.ts';

describe('fitWithin', () => {
  test('shrinks the longer side to the limit, keeping the shape', () => {
    assert.deepEqual(fitWithin(4032, 3024), { width: PHOTO_MAX_EDGE, height: 1200 }); // iPhone landscape
    assert.deepEqual(fitWithin(3024, 4032), { width: 1200, height: PHOTO_MAX_EDGE }); // portrait
  });
  test('never enlarges a small photo', () => {
    assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  });
  test('never returns a zero size', () => {
    assert.deepEqual(fitWithin(10000, 1), { width: PHOTO_MAX_EDGE, height: 1 });
  });
});

describe('renamed', () => {
  test('swaps the extension for the new type', () => {
    assert.equal(renamed('IMG_0042.HEIC', 'image/webp'), 'IMG_0042.webp');
    assert.equal(renamed('desk.photo.png', 'image/jpeg'), 'desk.photo.jpg');
    assert.equal(renamed('noext', 'image/webp'), 'noext.webp');
    assert.equal(renamed('.png', 'image/webp'), 'photo.webp');
  });
});
