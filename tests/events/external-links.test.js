// SA-17 (#57) and SA-34: imported events' links are only shown when they're
// https on their source's own host, and the importer never follows a
// redirect to another host or past robots.txt.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { SOURCE_HOSTS, safeExternalUrl } from '../../lib/events/sources.js';
import { PoliteClient, RedirectError, RobotsDisallowedError, MAX_REDIRECTS } from '../../lib/events/import/http.js';
import { saveImportedEvents } from '../../lib/events/import/store.ts';
import { getEventDetail, listUpcomingEvents } from '../../lib/events/queries.ts';
import { setup, NOW, HOUR } from './helpers.js';

describe('safeExternalUrl', () => {
  test('keeps https links on the source’s own host', () => {
    assert.equal(safeExternalUrl('stanford_events', 'https://events.stanford.edu/event/x?y=1'), 'https://events.stanford.edu/event/x?y=1');
    assert.equal(safeExternalUrl('gsb_site', 'https://www.gsb.stanford.edu/events/talk'), 'https://www.gsb.stanford.edu/events/talk');
    assert.equal(safeExternalUrl('stanford_live', 'https://live.stanford.edu/'), 'https://live.stanford.edu/');
    assert.deepEqual(Object.keys(SOURCE_HOSTS).sort(), ['gsb_site', 'stanford_events', 'stanford_live']);
  });

  test('drops everything else', () => {
    const bad = [
      ['stanford_events', 'http://events.stanford.edu/event/x'], // not https
      ['stanford_events', 'https://evil.example/event/x'], // another host
      ['stanford_events', 'https://events.stanford.edu.evil.example/x'], // look-alike host
      ['stanford_events', 'https://evil.example/events.stanford.edu'], // host in the path
      ['stanford_events', 'https://user:pw@events.stanford.edu/x'], // credentials
      ['stanford_events', 'https://events.stanford.edu:8443/x'], // a port
      ['stanford_events', 'https://www.gsb.stanford.edu/events/x'], // another source's host
      ['gsb_site', 'https://groups.stanford.edu/club/event'], // off-site row on the GSB listing
      ['gsb_site', 'javascript:alert(1)'],
      ['gsb_site', '//www.gsb.stanford.edu/events/x'], // relative: not a full URL
      ['gsb_os', 'https://events.stanford.edu/event/x'], // events made here have no external link
      ['stanford_events', null],
      ['stanford_events', 42],
      ['stanford_events', `https://events.stanford.edu/${'a'.repeat(2100)}`],
    ];
    for (const [source, url] of bad) assert.equal(safeExternalUrl(source, url), null, `${source} ${url}`);
  });
});

describe('pages only get checked links', () => {
  const imported = (id, url, h = 30) => ({
    source: 'gsb_site', externalId: id, externalUrl: url, title: `Talk ${id}`,
    startsAt: new Date(NOW.getTime() + h * HOUR), endsAt: new Date(NOW.getTime() + (h + 1) * HOUR),
    location: null, description: null, status: 'scheduled', category: 'academic',
  });

  test('an imported event with a link to another host shows no link, in the list or on its page', async () => {
    const ctx = await setup();
    await saveImportedEvents(ctx.db, 'gsb_site', [
      imported('ok', 'https://www.gsb.stanford.edu/events/ok'),
      imported('off', 'https://groups.stanford.edu/club/event', 31),
    ], { now: NOW, windowStart: NOW });
    const byTitle = Object.fromEntries((await listUpcomingEvents(ctx.db, { now: NOW })).map((e) => [e.title, e]));
    assert.equal(byTitle['Talk ok'].externalUrl, 'https://www.gsb.stanford.edu/events/ok');
    assert.equal(byTitle['Talk off'].externalUrl, null);
    const detail = await getEventDetail(ctx.db, byTitle['Talk off'].id, ctx.as('student'), { now: NOW });
    assert.equal(detail.externalUrl, null);
  });
});

/** A fake network: url → Response or (n) => Response, recording every request. */
function fakeNetwork(routes) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const r = routes[url];
    const res = typeof r === 'function' ? r(calls.filter((c) => c.url === url).length) : r;
    return res ?? new Response('', { status: 404 });
  };
  return { fetch, calls, urls: () => calls.map((c) => c.url) };
}
const ok = (body) => () => new Response(body);
const redirect = (to, status = 301) => () => new Response(null, { status, headers: { Location: to } });
const client = (net) => new PoliteClient({ fetch: net.fetch, sleep: async () => {}, clock: () => 0 });

describe('redirects in the importer', () => {
  test('fetch itself never follows redirects', async () => {
    const net = fakeNetwork({ 'https://a.example/robots.txt': ok(''), 'https://a.example/x': ok('hi') });
    await client(net).getText('https://a.example/x');
    assert.ok(net.calls.every((c) => c.init.redirect === 'manual'));
  });

  test('a same-host redirect is followed, after checking robots.txt for the new URL', async () => {
    const net = fakeNetwork({
      'https://a.example/robots.txt': ok('User-agent: *\nAllow: /'),
      'https://a.example/old': redirect('/new'),
      'https://a.example/new': ok('moved here'),
    });
    assert.equal(await client(net).getText('https://a.example/old'), 'moved here');
    assert.deepEqual(net.urls(), ['https://a.example/robots.txt', 'https://a.example/old', 'https://a.example/new']);
  });

  test('a redirect into a path robots.txt disallows is refused before it’s requested', async () => {
    const net = fakeNetwork({
      'https://a.example/robots.txt': ok('User-agent: *\nDisallow: /private'),
      'https://a.example/old': redirect('https://a.example/private/page'),
      'https://a.example/private/page': ok('secret'),
    });
    await assert.rejects(client(net).getText('https://a.example/old'), RobotsDisallowedError);
    assert.ok(!net.urls().includes('https://a.example/private/page'));
  });

  test('a redirect to another host is never followed, or retried', async () => {
    const net = fakeNetwork({
      'https://a.example/robots.txt': ok(''),
      'https://a.example/x': redirect('https://evil.example/x', 302),
      'https://evil.example/x': ok('nope'),
    });
    await assert.rejects(client(net).getText('https://a.example/x'), (e) => {
      assert.ok(e instanceof RedirectError);
      assert.match(e.message, /another host/);
      return true;
    });
    assert.deepEqual(net.urls(), ['https://a.example/robots.txt', 'https://a.example/x']);
  });

  test('a redirect from https to http on the same host is refused', async () => {
    const net = fakeNetwork({ 'https://a.example/robots.txt': ok(''), 'https://a.example/x': redirect('http://a.example/x') });
    await assert.rejects(client(net).getText('https://a.example/x'), /leaves https/);
  });

  test(`at most ${MAX_REDIRECTS} redirects`, async () => {
    const routes = { 'https://a.example/robots.txt': ok('') };
    for (let i = 0; i <= MAX_REDIRECTS + 1; i++) routes[`https://a.example/${i}`] = redirect(`/${i + 1}`);
    const net = fakeNetwork(routes);
    await assert.rejects(client(net).getText('https://a.example/0'), /too many redirects/);
    assert.equal(net.urls().filter((u) => !u.endsWith('robots.txt')).length, MAX_REDIRECTS + 1);
  });

  test('robots.txt: a same-host redirect is followed; one to another host means everything is disallowed', async () => {
    const same = fakeNetwork({
      'https://a.example/robots.txt': redirect('/robots-v2.txt'),
      'https://a.example/robots-v2.txt': ok('User-agent: *\nDisallow: /no'),
      'https://a.example/yes': ok('fine'),
    });
    const c1 = client(same);
    assert.equal(await c1.getText('https://a.example/yes'), 'fine');
    assert.equal(await c1.isAllowed('https://a.example/no'), false);

    const other = fakeNetwork({
      'https://b.example/robots.txt': redirect('https://evil.example/robots.txt'),
      'https://evil.example/robots.txt': ok('User-agent: *\nAllow: /'),
      'https://b.example/page': ok('x'),
    });
    await assert.rejects(client(other).getText('https://b.example/page'), RobotsDisallowedError);
    assert.ok(!other.urls().includes('https://evil.example/robots.txt'));
  });
});
