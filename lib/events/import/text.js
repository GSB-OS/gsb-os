// Text helpers for the Events importer. Pure functions, no dependencies.
//
// Imported events keep only a short plain-text excerpt of the source's
// description: HTML stripped, whitespace collapsed, at most 400 characters,
// with phone numbers and email addresses taken out (the project never stores
// phone numbers, and contact happens on the source site).

export const EXCERPT_MAX = 400;

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', eacute: 'é', egrave: 'è',
  aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', ouml: 'ö', auml: 'ä',
};

/**
 * Decodes HTML entities: named ones in the table, and numeric (&#039; &#x2019;).
 * @param {string} s
 */
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED_ENTITIES[/** @type {keyof NAMED_ENTITIES} */ (code.toLowerCase())] ?? m;
  });
}

/**
 * Plain text from an HTML fragment: drops script/style, turns tags into
 * spaces, decodes entities and collapses whitespace.
 * @param {string | null | undefined} html
 */
export function stripHtml(html) {
  if (!html) return '';
  const text = String(html)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ');
  return collapse(decodeEntities(text));
}

/** @param {string} s */
export function collapse(s) {
  return s.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
}

// US-style phone numbers: 650-725-4620, (650) 725 4620, 650.725.4620, +1 650 725 4620.
const PHONE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/**
 * Removes phone numbers and email addresses from text.
 * @param {string} s
 */
export function redactContacts(s) {
  return collapse(s.replace(EMAIL, ' ').replace(PHONE, ' ')).replace(/\s+([,.;:])/g, '$1');
}

/**
 * The excerpt stored for an imported event: plain text, no contact details,
 * at most `max` characters, cut at a word boundary with "…". Null if empty.
 * @param {string | null | undefined} htmlOrText
 * @param {number} [max]
 */
export function excerpt(htmlOrText, max = EXCERPT_MAX) {
  const text = redactContacts(stripHtml(htmlOrText));
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

/**
 * A title for comparing events across sources: lowercase, straight quotes,
 * no punctuation, single spaces. "A Conversation with X, MBA ’21" and
 * "A conversation with X MBA '21" compare equal.
 * @param {string} title
 */
export function normalizeTitle(title) {
  return collapse(
    decodeEntities(title)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[‘’ʼ`]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' '),
  );
}

/**
 * Cleans a title or a location name from a source: plain text, single line,
 * at most `max` characters.
 * @param {string | null | undefined} s
 * @param {number} max
 */
export function cleanLine(s, max) {
  const text = stripHtml(s);
  if (!text) return null;
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
