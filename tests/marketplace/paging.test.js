// Numbered pages for the Marketplace grid (lib/marketplace/paging.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { pageCount, pageItems, parsePageParam } from '../../lib/marketplace/paging.js';

describe('parsePageParam', () => {
  test('whole numbers from 1 pass; anything else is page 1', () => {
    assert.equal(parsePageParam('3'), 3);
    assert.equal(parsePageParam('999'), 999);
    for (const raw of [undefined, '', '0', '-1', '2.5', 'abc', '1000', ['2']]) assert.equal(parsePageParam(raw), 1, String(raw));
  });
});

describe('pageCount', () => {
  test('rounds up, and an empty grid is still one page', () => {
    assert.equal(pageCount(0, 24), 1);
    assert.equal(pageCount(24, 24), 1);
    assert.equal(pageCount(25, 24), 2);
    assert.equal(pageCount(42, 24), 2);
  });
});

describe('pageItems', () => {
  test('up to 7 pages: every number', () => {
    assert.deepEqual(pageItems(1, 1), [1]);
    assert.deepEqual(pageItems(2, 7), [1, 2, 3, 4, 5, 6, 7]);
  });

  test('more pages: first, last, current and neighbors, with gaps', () => {
    assert.deepEqual(pageItems(5, 10), [1, 'gap', 4, 5, 6, 'gap', 10]);
    assert.deepEqual(pageItems(1, 10), [1, 2, 3, 4, 5, 'gap', 10]);
    assert.deepEqual(pageItems(10, 10), [1, 'gap', 6, 7, 8, 9, 10]);
  });

  test('a gap never hides a single page', () => {
    for (let count = 8; count <= 20; count++) {
      for (let current = 1; current <= count; current++) {
        const items = pageItems(current, count);
        items.forEach((item, i) => {
          if (item !== 'gap') return;
          assert.ok(items[i + 1] - items[i - 1] > 2, `${current}/${count}: ${items.join(' ')}`);
        });
        assert.ok(items.includes(current) && items[0] === 1 && items.at(-1) === count);
      }
    }
  });
});
