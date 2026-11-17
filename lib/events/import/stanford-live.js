// Source 3: live.stanford.edu (Stanford Live performances).
//
// Not imported. live.stanford.edu's robots.txt allows only the crawlers it
// names and ends with "User-agent: * / Disallow: /", which covers our
// "GSB-OS-student-project" agent. Each run checks robots.txt again (one
// request) and reports the result, so the summary shows when that changes.
// Building the sitemap and event-page parser needs permission from Stanford
// Live, or a robots.txt that allows us; see docs/modules/events.md.

export const ORIGIN = 'https://live.stanford.edu';
export const SITEMAP_URL = `${ORIGIN}/sitemap`;

/**
 * @param {Pick<import('./http.js').PoliteClient, 'isAllowed'>} client
 * @returns {Promise<{ allowed: boolean }>}
 */
export async function checkStanfordLive(client) {
  return { allowed: await client.isAllowed(SITEMAP_URL) };
}
