// Hard caps on the daily import (lib/events/import/limits.js): requests,
// time, response size, pages and events per source. A capped source never
// removes stored events it didn't check.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { IMPORT_LIMITS, ImportLimitError, capEvents, earlier } from '../../lib/events/import/limits.js';
import { PoliteClient, readCapped } from '../../lib/events/import/http.js';
import { fetchStanfordEvents } from '../../lib/events/import/stanford-events.js';
import { fetchGsbSite } from '../../lib/events/import/gsb-site.js';
import { saveImportedEvents } from '../../lib/events/import/store.ts';
import { fixtureClient, GSB_ROUTES, NOW } from './import-fixtures.js';
import { setup } from './helpers.js';

const HOUR = 60 * 60 * 1000;

function fakeNetwork(handler) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    return handler(url);
  };
  return { fetch, calls };
}

function fakeTime() {
  let now = 0;
  return { clock: () => now, sleep: async (ms) => { now += ms; }, advance: (ms) => { now += ms; } };
}

const robotsOk = (url) => (url.endsWith('/robots.txt') ? new Response('User-agent: *\nAllow: /') : null);

describe('the caps themselves', () => {
  test('request timeout, response size, requests per site and the run budget all have a value', () => {
    assert.equal(IMPORT_LIMITS.requestTimeoutMs, 15_000);
    assert.equal(IMPORT_LIMITS.maxResponseBytes, 2_000_000);
    assert.equal(IMPORT_LIMITS.maxRequestsPerHost, 80);
    assert.equal(IMPORT_LIMITS.maxEventsPerSource, 300);
    // The run stops starting requests well before Vercel's 300 s function limit.
    assert.ok(IMPORT_LIMITS.runBudgetMs <= 240_000);
    // gsb.stanford.edu's worst case (10 s apart) fits in the budget.
    const gsbRequests = 1 + IMPORT_LIMITS.gsbMaxListingPages + IMPORT_LIMITS.gsbMaxEventPages;
    assert.ok(gsbRequests * 10_000 < IMPORT_LIMITS.runBudgetMs);
  });

  test('the client uses them by default', () => {
    const client = new PoliteClient({ fetch: async () => new Response('') });
    assert.equal(client.timeoutMs, IMPORT_LIMITS.requestTimeoutMs);
    assert.equal(client.maxResponseBytes, IMPORT_LIMITS.maxResponseBytes);
    assert.equal(client.maxRequestsPerHost, IMPORT_LIMITS.maxRequestsPerHost);
  });
});

describe('polite client caps', () => {
  test('stops at the request cap for a site, without retrying', async () => {
    const t = fakeTime();
    const net = fakeNetwork((url) => robotsOk(url) ?? new Response('ok'));
    const client = new PoliteClient({ fetch: net.fetch, ...t, maxRequestsPerHost: 3 });
    assert.equal(await client.getText('https://a.example/1'), 'ok'); // robots.txt + 1
    assert.equal(await client.getText('https://a.example/2'), 'ok'); // 3
    await assert.rejects(client.getText('https://a.example/3'), ImportLimitError);
    assert.equal(net.calls.length, 3);
    // Another site has its own count.
    assert.equal(await client.getText('https://b.example/1'), 'ok');
  });

  test('starts no request after the run budget, even to wait out a crawl delay', async () => {
    const t = fakeTime();
    const net = fakeNetwork((url) => robotsOk(url) ?? new Response('ok'));
    const budgetMs = 30_000;
    const client = new PoliteClient({ fetch: net.fetch, ...t, budgetMs, minDelaySeconds: { 'a.example': 10 } });
    const startedAt = [];
    let stopped = null;
    for (let i = 1; i <= 10 && !stopped; i++) {
      try {
        await client.getText(`https://a.example/${i}`);
        startedAt.push(t.clock());
      } catch (e) {
        stopped = e;
      }
    }
    assert.ok(stopped instanceof ImportLimitError, String(stopped));
    assert.match(stopped.message, /out of time/);
    // 10 s apart within a 30 s budget: a handful of requests, none started after the budget.
    assert.ok(startedAt.length >= 2 && startedAt.length <= 4, String(startedAt));
    assert.ok(startedAt.every((ms) => ms <= budgetMs));
  });

  test('refuses a response larger than the cap, by Content-Length or while reading', async () => {
    const big = 'x'.repeat(2_000);
    const net = fakeNetwork((url) =>
      robotsOk(url) ??
      (url.endsWith('/declared')
        ? new Response(big, { headers: { 'content-length': String(big.length) } })
        : new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close(); } }))),
    );
    const client = new PoliteClient({ fetch: net.fetch, ...fakeTime(), maxResponseBytes: 1_000 });
    await assert.rejects(client.getText('https://a.example/declared'), /larger than 1000 bytes/);
    await assert.rejects(client.getText('https://a.example/streamed'), ImportLimitError);
    // Not retried: robots.txt and one request each.
    assert.equal(net.calls.length, 3);
  });

  test('a response under the cap is read in full', async () => {
    assert.equal(await readCapped(new Response('héllo'), 100, 'u'), 'héllo');
  });

  test('a request that hangs is aborted after the timeout', async () => {
    const fetch = (url, init) =>
      url.endsWith('/robots.txt')
        ? Promise.resolve(new Response(''))
        : new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    const client = new PoliteClient({ fetch, sleep: async () => {}, timeoutMs: 20, maxAttempts: 1 });
    await assert.rejects(client.getText('https://slow.example/x'), /aborted/);
  });
});

describe('events per source', () => {
  const ev = (h) => ({ startsAt: new Date(NOW.getTime() + h * HOUR) });

  test('keeps the soonest, and says how far the list is complete', () => {
    const events = [ev(5), ev(1), ev(3), ev(2), ev(4)];
    const capped = capEvents(events, 3);
    assert.deepEqual(capped.events.map((e) => e.startsAt), [ev(1), ev(2), ev(3)].map((e) => e.startsAt));
    assert.deepEqual(capped.coveredUntil, ev(4).startsAt);
    assert.equal(capped.dropped, 2);
  });

  test('under the cap, nothing changes', () => {
    const events = [ev(1), ev(2)];
    assert.deepEqual(capEvents(events, 3), { events, coveredUntil: null, dropped: 0 });
  });

  test('earlier() picks the earlier date, treating null as no limit', () => {
    const a = new Date(1), b = new Date(2);
    assert.equal(earlier(a, b), a);
    assert.equal(earlier(null, b), b);
    assert.equal(earlier(a, null), a);
    assert.equal(earlier(null, null), null);
  });
});

describe('saving a capped list', () => {
  const imported = (id, h) => ({
    source: 'stanford_events', externalId: id, externalUrl: `https://events.stanford.edu/event/${id}`,
    title: `Talk ${id}`, startsAt: new Date(NOW.getTime() + h * HOUR), endsAt: new Date(NOW.getTime() + (h + 1) * HOUR),
    location: null, description: null, status: 'scheduled', category: 'academic',
  });
  const ids = async (db) =>
    (await db.query("select external_id from events where source = 'stanford_events' order by external_id")).map((r) => r.external_id);

  test('stored events after coveredUntil are kept, not removed as "no longer listed"', async () => {
    const { db } = await setup();
    const opts = { now: NOW, windowStart: new Date(NOW.getTime() - HOUR) };
    await saveImportedEvents(db, 'stanford_events', [imported('a', 1), imported('b', 2), imported('c', 30)], opts);
    // The next run is capped: it only got 'a', and is complete up to 10 h from now.
    const counts = await saveImportedEvents(db, 'stanford_events', [imported('a', 1)], {
      ...opts, coveredUntil: new Date(NOW.getTime() + 10 * HOUR),
    });
    assert.equal(counts.removed, 1); // 'b' was in the checked range and is gone
    assert.deepEqual(await ids(db), ['a', 'c']);
  });
});

describe('source caps', () => {
  test('events.stanford.edu: more pages than the cap fails the source instead of saving part of it', async () => {
    const asked = [];
    const client = {
      getJson: async (url) => {
        asked.push(url);
        const key = url.includes('/departments') ? 'departments' : 'events';
        return { [key]: [], page: { current: 1, total: key === 'events' ? 3 : 1 }, ...(key === 'events' ? { events: [{ event: {} }] } : {}) };
      },
    };
    await assert.rejects(fetchStanfordEvents(client, { now: NOW, maxPages: 2 }), (e) => {
      assert.ok(e instanceof ImportLimitError);
      assert.match(e.message, /more than 2 pages of events/);
      return true;
    });
    assert.equal(asked.filter((u) => u.includes('/events?')).length, 2);
  });

  test('gsb.stanford.edu: event pages past the cap come from the listing alone', async () => {
    // As in import-sources.test.js: this one is on events.stanford.edu too, so its page isn't fetched.
    const skip = (title) => title.includes('Kanishka Narayan');
    const client = fixtureClient(GSB_ROUTES);
    const full = await fetchGsbSite(fixtureClient(GSB_ROUTES), { now: NOW, skip });
    const capped = await fetchGsbSite(client, { now: NOW, skip, limits: { gsbMaxListingPages: 5, gsbMaxEventPages: 1 } });
    assert.ok(full.pagesRead > 1);
    assert.equal(capped.pagesRead, 1);
    assert.equal(capped.listingOnly, full.pagesRead - 1);
    assert.equal(client.asked.filter((u) => u !== 'https://www.gsb.stanford.edu/events').length, 1);
    // Same events either way, just with less detail.
    assert.equal(capped.events.length, full.events.length);
    assert.equal(capped.coveredUntil, null);
  });

  test('gsb.stanford.edu: a listing longer than the page cap says how far it got', async () => {
    // The fixture's page 1 ends on Jan 15, 2027. Thirty days from Dec 20 goes
    // past that, so the listing would need page 2.
    const now = new Date('2026-12-20T17:00:00Z');
    const client = fixtureClient(GSB_ROUTES);
    const result = await fetchGsbSite(client, { now, limits: { gsbMaxListingPages: 1, gsbMaxEventPages: 0 } });
    assert.deepEqual(client.asked, ['https://www.gsb.stanford.edu/events']);
    // Pacific midnight starting Jan 15: that day may be incomplete, so it isn't counted as checked.
    assert.deepEqual(result.coveredUntil, new Date('2027-01-15T08:00:00Z'));
  });
});
