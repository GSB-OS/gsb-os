// robots.txt for the Events importer (RFC 9309, plus Crawl-delay).
// Pure functions: parse the file, then ask whether a path is allowed for our
// user agent and how long to wait between requests.
//
// - The group for our product token wins; otherwise the `*` group.
// - Within a group the longest matching rule wins; on a tie, Allow wins.
// - `*` matches any characters and a trailing `$` anchors the end.

/** @typedef {{ allow: boolean, pattern: string }} RobotsRule */
/** @typedef {{ agents: string[], rules: RobotsRule[], crawlDelay: number | null }} RobotsGroup */

/**
 * @param {string} text
 * @returns {RobotsGroup[]}
 */
export function parseRobots(text) {
  /** @type {RobotsGroup[]} */
  const groups = [];
  /** @type {RobotsGroup | null} */
  let current = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' || key === 'disallow') {
      // An empty Disallow allows everything: no rule.
      if (value) current.rules.push({ allow: key === 'allow', pattern: value });
    } else if (key === 'crawl-delay') {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = n;
    }
  }
  return groups;
}

/**
 * The group that applies to `userAgent` (its product token, case-insensitive),
 * or the `*` group, or null.
 * @param {RobotsGroup[]} groups
 * @param {string} userAgent
 */
export function groupFor(groups, userAgent) {
  const token = userAgent.toLowerCase().split('/')[0];
  const mine = groups.filter((g) => g.agents.includes(token));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  if (chosen.length === 0) return null;
  // Several groups for the same agent are merged.
  return {
    agents: chosen.flatMap((g) => g.agents),
    rules: chosen.flatMap((g) => g.rules),
    crawlDelay: chosen.reduce((/** @type {number | null} */ d, g) => (g.crawlDelay ?? d), null),
  };
}

/** @param {string} pattern */
function toRegExp(pattern) {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`);
}

/**
 * Whether `pathAndQuery` (e.g. "/events?page=1") may be fetched.
 * @param {RobotsGroup[]} groups
 * @param {string} userAgent
 * @param {string} pathAndQuery
 */
export function isAllowed(groups, userAgent, pathAndQuery) {
  const group = groupFor(groups, userAgent);
  if (!group) return true;
  /** @type {RobotsRule | null} */
  let best = null;
  for (const rule of group.rules) {
    if (!toRegExp(rule.pattern).test(pathAndQuery)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/**
 * Crawl-delay in seconds for `userAgent`, or null if the file doesn't set one.
 * @param {RobotsGroup[]} groups
 * @param {string} userAgent
 */
export function crawlDelay(groups, userAgent) {
  return groupFor(groups, userAgent)?.crawlDelay ?? null;
}
