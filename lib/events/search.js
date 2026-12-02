// Search on /events (?q=founder). Rodrigo, user test Dec 2: "I type founder,
// or AI, or startup, and I see those." Every word must appear, at the start of
// a word, in the title, description, place or host. Start-of-word matching
// keeps "AI" from matching "said", while "found" still finds "founders".

/** Longest search we keep, in characters. */
export const SEARCH_MAX = 80;
/** Words after this many are ignored. */
const MAX_WORDS = 6;

/**
 * The ?q param, tidied: control characters out, spaces collapsed, trimmed, at
 * most SEARCH_MAX characters. Null when there's nothing to search for.
 * @param {unknown} value
 * @returns {string | null}
 */
export function parseSearchParam(value) {
  if (typeof value !== 'string') return null;
  const q = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX).trim();
  return q || null;
}

/**
 * The words of a search as Postgres regular expressions for ~* (case
 * insensitive): "\\m" (start of a word) plus the word with regex characters
 * escaped. Punctuation around a word is dropped ("“AI”," is "AI"), repeats
 * are dropped, and at most MAX_WORDS are kept.
 * @param {string | null} q
 * @returns {string[]}
 */
export function searchPatterns(q) {
  if (!q) return [];
  const words = q
    .toLowerCase()
    .split(' ')
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  return [...new Set(words)].slice(0, MAX_WORDS).map((w) => `\\m${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
}
