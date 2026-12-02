// Numbered pages for the Marketplace grid (?page=2): which page the URL asks
// for, how many pages there are, and which page numbers the pager shows.

/** The most pages a URL can ask for; anything past the last page goes to the last one. */
export const PAGE_MAX = 999;

/**
 * The page a ?page= value asks for: a whole number from 1, or 1 for
 * anything else (missing, 0, "abc", "2.5").
 * @param {string | string[] | undefined} raw
 * @returns {number}
 */
export function parsePageParam(raw) {
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw)) return 1;
  const n = Number(raw);
  return n >= 1 && n <= PAGE_MAX ? n : 1;
}

/**
 * How many pages `total` listings fill, `size` to a page (at least 1).
 * @param {number} total
 * @param {number} size
 */
export function pageCount(total, size) {
  return Math.max(1, Math.ceil(total / size));
}

/**
 * The page numbers the pager shows: all of them up to 7 pages, otherwise
 * the first, the last, and the current one with its neighbors, with "gap"
 * where numbers are left out. 10 pages on page 5: 1 … 4 5 6 … 10.
 * @param {number} current
 * @param {number} count
 * @returns {(number | 'gap')[]}
 */
export function pageItems(current, count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const shown = new Set([1, count, current - 1, current, current + 1].filter((n) => n >= 1 && n <= count));
  // Near either end, show enough numbers that a gap never hides just one page.
  if (current <= 4) [2, 3, 4, 5].forEach((n) => shown.add(n));
  if (current >= count - 3) [count - 4, count - 3, count - 2, count - 1].forEach((n) => shown.add(n));
  const sorted = [...shown].sort((a, b) => a - b);
  /** @type {(number | 'gap')[]} */
  const items = [];
  for (const n of sorted) {
    const prev = items[items.length - 1];
    if (typeof prev === 'number' && n - prev === 2) items.push(prev + 1);
    else if (typeof prev === 'number' && n - prev > 2) items.push('gap');
    items.push(n);
  }
  return items;
}
