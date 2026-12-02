// The event page's "Back to ..." links return to the Events view the student
// came from (the list, the calendar or My events), with its filters. Links to
// an event page carry that view as ?back=/events/calendar?view=week&..., and
// the event page reads it back with parseBackParam.
//
// ?back is user input in a URL, so only our own Events views are accepted,
// and only their known filter keys are kept. Anything else falls back to the
// upcoming list. That also rules out open redirects (//evil.example,
// https://..., javascript:).

import { parseSearchParam } from './search.js';

/** Each view we return to: its label and the query keys it understands. */
const VIEWS = Object.freeze({
  '/events': { label: 'Back to events', keys: ['q', 'category', 'from', 'after'] },
  '/events/calendar': { label: 'Back to calendar', keys: ['view', 'date', 'category', 'from'] },
  '/events/mine': { label: 'Back to My events', keys: [] },
});

/** No ?back, or one we don't accept: the upcoming list. */
export const DEFAULT_BACK = Object.freeze({ href: '/events', label: 'Back to events' });

const MAX_LENGTH = 500;
// Filter values are short slugs, dates and pagination cursors.
const VALUE = /^[A-Za-z0-9._~-]{1,200}$/;

/**
 * Where the event page's back links go.
 * @param {unknown} value the raw ?back search param
 * @returns {{ href: string, label: string }}
 */
export function parseBackParam(value) {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return DEFAULT_BACK;
  // Must be a path on this site: one leading slash, not "//host" or "/\host".
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_BACK;
  let url;
  try {
    url = new URL(value, 'http://gsb-os.invalid');
  } catch {
    return DEFAULT_BACK;
  }
  if (url.origin !== 'http://gsb-os.invalid') return DEFAULT_BACK;
  const view = Object.hasOwn(VIEWS, url.pathname) ? VIEWS[/** @type {keyof typeof VIEWS} */ (url.pathname)] : null;
  if (!view) return DEFAULT_BACK;

  const kept = new URLSearchParams();
  for (const key of view.keys) {
    const v = url.searchParams.get(key);
    // A search is free text: kept only if it's already in its tidy form.
    if (v !== null && (key === 'q' ? parseSearchParam(v) === v : VALUE.test(v))) kept.set(key, v);
  }
  return { href: kept.size ? `${url.pathname}?${kept}` : url.pathname, label: view.label };
}

/**
 * A link to an event page that remembers where it was opened from.
 * @param {number} id
 * @param {string | null | undefined} back the current Events view, such as "/events?category=sports"
 * @param {Record<string, string>} [extra] more query params for the event page (confirm, notice)
 */
export function eventHref(id, back, extra = {}) {
  const q = new URLSearchParams(extra);
  if (back && back !== DEFAULT_BACK.href) q.set('back', back);
  return q.size ? `/events/${id}?${q}` : `/events/${id}`;
}
