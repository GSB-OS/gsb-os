// Importer plumbing: text cleanup, robots.txt and the polite HTTP client.
// A fake fetch stands in for the network; sleeps are recorded, not waited.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { excerpt, normalizeTitle, redactContacts, stripHtml, decodeEntities } from '../../lib/events/import/text.js';
import { crawlDelay, isAllowed, parseRobots } from '../../lib/events/import/robots.js';
import { HttpError, PoliteClient, RobotsDisallowedError, USER_AGENT } from '../../lib/events/import/http.js';

const fixture = (name) => fs.readFileSync(new URL(`./fixtures/import/${name}`, import.meta.url), 'utf8');

describe('text', () => {
  test('strips HTML and decodes entities', () => {
    assert.equal(stripHtml('<p>Guido&#039;s <b>career</b>&nbsp;&amp; more</p><script>x()</script>'), "Guido's career & more");
    assert.equal(decodeEntities('Fri &ndash; Sat &#x2019;21'), 'Fri – Sat ’21');
  });

  test('removes phone numbers and email addresses', () => {
    assert.equal(
      redactContacts('Call 650-555-0100, (650) 555 0100 or +1 650.555.0100, or email a.b@example.edu.'),
      'Call, or, or email.',
    );
    assert.equal(redactContacts('Room 102 in 2026'), 'Room 102 in 2026');
  });

  test('excerpts are plain text, at most 400 characters, cut at a word', () => {
    const long = `<p>${'word '.repeat(200)}</p>`;
    const e = excerpt(long);
    assert.ok(e.length <= 400, `${e.length} characters`);
    assert.ok(e.endsWith('word…'));
    assert.equal(excerpt('<p> </p>'), null);
    assert.equal(excerpt('Short.'), 'Short.');
    assert.equal(excerpt('About this Event ​When'), 'About this Event When');
  });

  test('titles compare across sources', () => {
    assert.equal(
      normalizeTitle('A Conversation with Kanishka Narayan, MBA ’21, U.K. Minister for AI'),
      normalizeTitle("A conversation with Kanishka Narayan MBA '21 U.K. minister for AI"),
    );
    assert.equal(normalizeTitle('Stanford Forum on AI &amp; Tax Policy'), 'stanford forum on ai and tax policy');
  });
});

describe('robots.txt', () => {
  test('events.stanford.edu: API allowed, search disallowed, 1 second delay', () => {
    const r = parseRobots(fixture('robots-events-stanford.txt'));
    assert.equal(isAllowed(r, USER_AGENT, '/api/2/events?start=2026-11-13&days=30&pp=100&page=1'), true);
    assert.equal(isAllowed(r, USER_AGENT, '/search?q=gsb'), false);
    assert.equal(isAllowed(r, USER_AGENT, '/search/events.ics'), true); // longer Allow wins
    assert.equal(crawlDelay(r, USER_AGENT), 1);
  });

  test('www.gsb.stanford.edu: events allowed, admission events and /node/ disallowed, 10 second delay', () => {
    const r = parseRobots(fixture('robots-gsb.txt'));
    assert.equal(isAllowed(r, USER_AGENT, '/events'), true);
    assert.equal(isAllowed(r, USER_AGENT, '/events?page=1'), true);
    assert.equal(isAllowed(r, USER_AGENT, '/events/conversation-cyril-ramaphosa-president-south-africa'), true);
    assert.equal(isAllowed(r, USER_AGENT, '/programs/mba/admission/events/'), false);
    assert.equal(isAllowed(r, USER_AGENT, '/node/123'), false);
    assert.equal(crawlDelay(r, USER_AGENT), 10);
    assert.equal(isAllowed(r, 'SemrushBot', '/events'), false);
  });

  test('live.stanford.edu disallows everyone it does not name, including us', () => {
    const r = parseRobots(fixture('robots-live.txt'));
    assert.equal(isAllowed(r, USER_AGENT, '/sitemap'), false);
    assert.equal(isAllowed(r, USER_AGENT, '/events/'), false);
    assert.equal(isAllowed(r, 'Googlebot', '/sitemap'), true);
  });

  test('wildcards, $ anchors and ties', () => {
    const r = parseRobots('User-agent: *\nDisallow: /*.pdf$\nDisallow: /a\nAllow: /a\nDisallow: /tel:*');
    assert.equal(isAllowed(r, USER_AGENT, '/files/x.pdf'), false);
    assert.equal(isAllowed(r, USER_AGENT, '/files/x.pdf?download=1'), true);
    assert.equal(isAllowed(r, USER_AGENT, '/a/b'), true); // tie: Allow wins
    assert.equal(isAllowed(parseRobots(''), USER_AGENT, '/anything'), true);
  });
});

/** A fake network: url → response (string body, status, or a function). */
function fakeNetwork(routes) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    let r = routes[url];
    if (typeof r === 'function') r = r(calls.filter((c) => c.url === url).length);
    if (r === undefined) r = { status: 404, body: '' };
    if (r instanceof Error) throw r;
    if (typeof r === 'string') r = { status: 200, body: r };
    return new Response(r.body ?? '', { status: r.status, headers: r.headers ?? {} });
  };
  return { fetch, calls };
}

/** A clock that only moves when the client sleeps. */
function fakeTime() {
  let now = 0;
  const sleeps = [];
  return {
    clock: () => now,
    sleep: async (ms) => { sleeps.push(ms); now += ms; },
    sleeps,
  };
}

describe('polite client', () => {
  test('identifies itself, never sends credentials, and reads robots.txt first', async () => {
    const net = fakeNetwork({
      'https://example.edu/robots.txt': 'User-agent: *\nAllow: /',
      'https://example.edu/page': 'hello',
    });
    const t = fakeTime();
    const client = new PoliteClient({ fetch: net.fetch, ...t });
    assert.equal(await client.getText('https://example.edu/page'), 'hello');
    assert.deepEqual(net.calls.map((c) => c.url), ['https://example.edu/robots.txt', 'https://example.edu/page']);
    for (const { init } of net.calls) {
      assert.equal(init.headers['User-Agent'], 'GSB-OS-student-project');
      assert.equal(init.credentials, 'omit');
      assert.deepEqual(Object.keys(init.headers).sort(), ['Accept', 'User-Agent']); // no Cookie, no Authorization
    }
  });

  test('refuses what robots.txt disallows, without requesting it', async () => {
    const net = fakeNetwork({ 'https://live.example/robots.txt': fixture('robots-live.txt') });
    const client = new PoliteClient({ fetch: net.fetch, ...fakeTime() });
    await assert.rejects(client.getText('https://live.example/sitemap'), RobotsDisallowedError);
    assert.deepEqual(net.calls.map((c) => c.url), ['https://live.example/robots.txt']);
  });

  test('a robots.txt that fails with 5xx means stay out; a missing one means allowed', async () => {
    const net = fakeNetwork({
      'https://down.example/robots.txt': { status: 503 },
      'https://none.example/page': 'ok',
    });
    const client = new PoliteClient({ fetch: net.fetch, ...fakeTime() });
    assert.equal(await client.isAllowed('https://down.example/page'), false);
    assert.equal(await client.getText('https://none.example/page'), 'ok');
  });

  test('waits the crawl delay between requests to the same site', async () => {
    const net = fakeNetwork({
      'https://gsb.example/robots.txt': 'User-agent: *\nCrawl-delay: 10',
      'https://gsb.example/a': 'a',
      'https://gsb.example/b': 'b',
    });
    const t = fakeTime();
    const client = new PoliteClient({ fetch: net.fetch, ...t, minDelaySeconds: { 'gsb.example': 2 } });
    await Promise.all([client.getText('https://gsb.example/a'), client.getText('https://gsb.example/b')]);
    // robots.txt, then a 10 s later, then b 10 s after that: one at a time.
    assert.deepEqual(t.sleeps, [10000, 10000]);
  });

  test('retries 503 gently, honoring Retry-After, then gives up after 3 attempts', async () => {
    const net = fakeNetwork({
      'https://flaky.example/robots.txt': '',
      'https://flaky.example/x': (n) => (n < 3 ? { status: 503, headers: { 'Retry-After': '30' } } : 'finally'),
      'https://broken.example/robots.txt': '',
      'https://broken.example/x': { status: 500 },
    });
    const t = fakeTime();
    const client = new PoliteClient({ fetch: net.fetch, ...t, minDelaySeconds: { 'flaky.example': 0, 'broken.example': 0 } });
    assert.equal(await client.getText('https://flaky.example/x'), 'finally');
    assert.deepEqual(t.sleeps, [30000, 30000]); // Retry-After beats the 5 s / 15 s backoff
    await assert.rejects(client.getText('https://broken.example/x'), (e) => e instanceof HttpError && e.status === 500);
    assert.equal(net.calls.filter((c) => c.url === 'https://broken.example/x').length, 3);
  });

  test('does not retry a 404', async () => {
    const net = fakeNetwork({ 'https://site.example/robots.txt': '' });
    const client = new PoliteClient({ fetch: net.fetch, ...fakeTime() });
    await assert.rejects(client.getText('https://site.example/missing'), (e) => e instanceof HttpError && e.status === 404);
    assert.equal(net.calls.filter((c) => c.url === 'https://site.example/missing').length, 1);
  });
});

describe('polite client timeout', () => {
  test('the request timeout covers the whole body, so a stalled response cannot outrun the run', async () => {
    // Headers and the first chunk arrive at once; the rest never does.
    const stalled = async (url, { signal }) => {
      if (url.endsWith('/robots.txt')) return new Response('');
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('<html>'));
          signal.addEventListener('abort', () => controller.error(signal.reason));
        },
      });
      return new Response(body, { headers: { 'content-type': 'text/html' } });
    };
    const client = new PoliteClient({
      fetch: stalled,
      sleep: async () => {},
      maxAttempts: 1,
      timeoutMs: 50,
      minDelaySeconds: { 'slow.example': 0 },
    });
    const started = Date.now();
    await assert.rejects(client.getText('https://slow.example/events'));
    assert.ok(Date.now() - started < 2000, 'gave up at the timeout instead of waiting for the body');
  });
});
