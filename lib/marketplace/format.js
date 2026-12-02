// Display formats for the Marketplace module, from the Formats table in
// design-system/voice-and-writing.md.
//
//   Price   $40, $1,200, $25.50, Free   (never $40.00)

/**
 * "$40", "$1,200", "$25.50" or "Free".
 * @param {number} cents whole cents, 0 or more
 */
export function formatPrice(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError(`Invalid price: ${cents}`);
  if (cents === 0) return 'Free';
  const dollars = Math.floor(cents / 100).toLocaleString('en-US');
  const rest = cents % 100;
  return rest === 0 ? `$${dollars}` : `$${dollars}.${String(rest).padStart(2, '0')}`;
}

/**
 * The price as the edit form shows it: "40", "25.50", or "" for free (so the
 * field is empty, matching "Leave empty if it's free").
 * @param {number} cents
 */
export function priceInputValue(cents) {
  if (cents === 0) return '';
  const rest = cents % 100;
  const dollars = String(Math.floor(cents / 100));
  return rest === 0 ? dollars : `${dollars}.${String(rest).padStart(2, '0')}`;
}

/**
 * The "Contact seller" link: a mailto with the subject filled in, e.g.
 * "GSB OS: IKEA desk". Spaces are encoded as %20, not "+", which mail apps
 * would show literally.
 * @param {{ email: string, title: string }} listing
 */
export function contactSellerHref({ email, title }) {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(`GSB OS: ${title}`)}`;
}

/**
 * Alt text for a listing photo: the listing title, plus the photo number
 * when there's more than one ("IKEA desk, photo 2 of 3").
 * @param {string} title
 * @param {number} index 0-based position
 * @param {number} count photos on the listing
 */
export function photoAlt(title, index, count) {
  return count > 1 ? `${title}, photo ${index + 1} of ${count}` : title;
}

const DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'America/Los_Angeles',
});

/**
 * "Thu, Nov 12", in Pacific time (writing guide: Date).
 * @param {Date} date
 */
export function formatDate(date) {
  return DATE.format(date);
}

/**
 * When a listing was posted, from the writing guide's relative-time row:
 * "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago", and after
 * 7 days the date ("Thu, Nov 12").
 * @param {Date} date
 * @param {Date} now
 */
export function formatPosted(date, now) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(date);
}

/**
 * "Bruno Trindade" → "Bruno T." (writing guide: people in public lists are
 * first name and last initial). One-word names stay as they are.
 * @param {string} name
 */
export function shortName(name) {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

/**
 * A listing's past prices for its page, newest first: each price, when it was
 * set ("Thu, Nov 12", or "When listed" for the first undated one) and how it
 * moved from the price before ("Marked down $10", "Marked up $5", "Listed").
 * @param {{ priceCents: number, at: Date | null }[]} history oldest first
 * @returns {{ price: string, when: string, change: string, direction: 'down' | 'up' | 'listed' }[]}
 */
export function priceHistoryRows(history) {
  const rows = history.map((p, i) => {
    const prev = i > 0 ? history[i - 1].priceCents : null;
    const diff = prev === null ? 0 : p.priceCents - prev;
    /** @type {'down' | 'up' | 'listed'} */
    const direction = prev === null ? 'listed' : diff < 0 ? 'down' : 'up';
    const change =
      direction === 'listed'
        ? 'Listed'
        : p.priceCents === 0
          ? 'Now free'
          : `Marked ${direction} ${formatPrice(Math.abs(diff))}`;
    return { price: formatPrice(p.priceCents), when: p.at ? formatDate(p.at) : 'When listed', change, direction };
  });
  return rows.reverse();
}

/**
 * Whether a listing's price has changed since it was listed, so its page
 * shows "Past prices".
 * @param {{ priceCents: number }[]} history
 */
export function hasPriceChanges(history) {
  return history.length > 1;
}
