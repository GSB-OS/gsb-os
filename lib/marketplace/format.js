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
