// Shared by the importer tests: fixtures by name, and a client that serves
// them by URL instead of the network.
import fs from 'node:fs';

export const fixture = (name) => fs.readFileSync(new URL(`./fixtures/import/${name}`, import.meta.url), 'utf8');
export const json = (name) => JSON.parse(fixture(name));

export const NOW = new Date('2026-11-13T17:00:00Z'); // Fri, Nov 13 · 9:00 am Pacific

/** A client that serves fixtures by URL and records what was asked for. */
export function fixtureClient(routes) {
  const asked = [];
  const get = async (url) => {
    asked.push(url);
    const name = routes[url];
    if (name === undefined) throw new Error(`No fixture for ${url}`);
    if (name instanceof Error) throw name;
    return fixture(name);
  };
  return {
    asked,
    getText: get,
    getJson: async (url) => JSON.parse(await get(url)),
    isAllowed: async () => true,
  };
}

export const LOCALIST_ROUTES = {
  'https://events.stanford.edu/api/2/departments?pp=100&page=1': 'localist-departments.json',
  'https://events.stanford.edu/api/2/events?start=2026-11-13&days=30&pp=100&page=1': 'localist-events-page1.json',
  'https://events.stanford.edu/api/2/events?start=2026-11-13&days=30&pp=100&page=2': 'localist-events-page2.json',
};

export const GSB_ROUTES = {
  'https://www.gsb.stanford.edu/events': 'gsb-listing.html',
  'https://www.gsb.stanford.edu/events/conversation-cyril-ramaphosa-president-south-africa': 'gsb-event-ramaphosa.html',
  'https://www.gsb.stanford.edu/events/2026-california-econometrics-conference-honor-guido-imbens': 'gsb-event-econometrics.html',
  'https://www.gsb.stanford.edu/events/stanford-forum-ai-tax-policy': 'gsb-event-ai-tax-policy.html',
};

