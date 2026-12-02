// Shared events (CareerHub, MBA blasts): checking a pasted list, saving it,
// migration 005, and that the daily import leaves them alone.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, NOW } from './helpers.js';
import { parseSharedEvents, saveSharedEvents, safeLink, SHARED_LIMITS } from '../../lib/events/shared-events.ts';
import { saveImportedEvents } from '../../lib/events/import/store.ts';
import { getEventDetail, listUpcomingEvents } from '../../lib/events/queries.ts';
import { signUp } from '../../lib/events/mutations.ts';
import { isImported, isShared, SOURCE_LABELS } from '../../lib/events/sources.js';

const blast = (o = {}) => ({
  source: 'blast',
  externalId: 'blast-abc-1',
  title: 'Board game night',
  startsAt: '2026-12-02T18:30:00-08:00',
  endsAt: '2026-12-02T20:00:00-08:00',
  location: 'EVGR Building C 158',
  description: 'Board games before the break.',
  url: 'https://partiful.com/e/abc',
  postedBy: 'Gaming Club',
  category: 'social',
  ...o,
});
const careerhub = (o = {}) => ({
  ...blast(),
  source: 'careerhub',
  externalId: 'careerhub-30006101393606',
  title: 'Jump Start Your Job Search',
  url: 'https://business-gsb-stanford.12twenty.com/events#/events/30006101393606',
  postedBy: 'Career Management Center',
  category: 'career',
  ...o,
});
const ok = (list) => {
  const r = parseSharedEvents(list);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  return r.events;
};

describe('checking a pasted list', () => {
  test('a good list, as text or as objects', () => {
    const events = ok(JSON.stringify([blast(), careerhub()]));
    assert.equal(events.length, 2);
    assert.deepEqual(events[0].startsAt, new Date('2026-12-03T02:30:00Z'));
    assert.equal(events[0].status, 'scheduled');
    assert.equal(ok([blast({ url: null, location: '' })])[0].location, null);
  });

  test('broken JSON or not a list', () => {
    for (const bad of ['{', '{"a":1}', '[]', 'null', '42']) assert.equal(parseSharedEvents(bad).ok, false);
    assert.equal(parseSharedEvents(Array.from({ length: SHARED_LIMITS.events + 1 }, (_, i) => blast({ externalId: `b${i}` }))).ok, false);
  });

  const bad = {
    'another source': { source: 'gsb_os' },
    'a daily-import source': { source: 'stanford_events' },
    'no id': { externalId: '' },
    'an id with spaces': { externalId: 'a b' },
    'a short title': { title: 'Hi' },
    'a long title': { title: 'x'.repeat(121) },
    'a time without offset': { startsAt: '2026-12-02T18:30:00' },
    'a date only': { startsAt: '2026-12-02' },
    'an impossible date': { startsAt: '2026-13-40T18:30:00-08:00' },
    'ending before it starts': { endsAt: '2026-12-02T18:00:00-08:00' },
    'lasting over 14 days': { endsAt: '2026-12-20T18:00:00-08:00' },
    'no one who posted it': { postedBy: '  ' },
    'an unknown category': { category: 'party' },
    'an http link': { url: 'http://partiful.com/e/abc' },
    'a javascript link': { url: 'javascript:alert(1)' },
    'a link with a password': { url: 'https://a:b@partiful.com/' },
    'a link with a port': { url: 'https://partiful.com:8443/' },
    'an unknown status': { status: 'maybe' },
    'a long description': { description: 'x'.repeat(1001) },
  };
  for (const [what, o] of Object.entries(bad)) {
    test(`refuses ${what}`, () => assert.equal(parseSharedEvents([blast(o)]).ok, false));
  }

  test('a CareerHub event needs its link', () => assert.equal(parseSharedEvents([careerhub({ url: null })]).ok, false));

  test('one bad entry: nothing saved, and every problem listed by number', () => {
    const r = parseSharedEvents([blast(), blast({ externalId: 'b2', title: 'x' }), blast({ externalId: 'b3', category: 'x' })]);
    assert.equal(r.ok, false);
    assert.equal(r.errors.length, 2);
    assert.match(r.errors[0], /^Event 2/);
    assert.match(r.errors[1], /^Event 3/);
  });

  test('the same event twice in one list', () => assert.equal(parseSharedEvents([blast(), blast()]).ok, false));

  test('safeLink keeps only plain https links', () => {
    assert.equal(safeLink('https://forms.gle/x'), 'https://forms.gle/x');
    for (const b of ['ftp://x', 'data:text/html,hi', '//x.com', 'https://', 42]) assert.equal(safeLink(b), null);
  });
});

describe('saving', () => {
  test('saves, then updates instead of duplicating', async () => {
    const ctx = await setup();
    assert.deepEqual(await saveSharedEvents(ctx.db, ok([blast(), careerhub()]), { now: NOW }), { added: 2, updated: 0 });
    assert.deepEqual(await saveSharedEvents(ctx.db, ok([blast({ title: 'Board game night (moved)' })]), { now: NOW }), { added: 0, updated: 1 });
    const rows = await ctx.db.query("select title, posted_by from events where source = 'blast'");
    assert.deepEqual(rows, [{ title: 'Board game night (moved)', posted_by: 'Gaming Club' }]);
  });

  test('a blast without a link is fine', async () => {
    const ctx = await setup();
    await saveSharedEvents(ctx.db, ok([blast({ url: null })]), { now: NOW });
    const [{ n }] = await ctx.db.query("select count(*)::int as n from events where source = 'blast' and external_url is null");
    assert.equal(n, 1);
  });

  test('the database refuses what the form would never send', async () => {
    const ctx = await setup();
    const insert = (source, extra) =>
      ctx.db.query(
        `insert into events (source, external_id, external_url, title, category, starts_at, ends_at, posted_by, capacity)
         values ($1, $2, $3, 'T', 'social', now(), now() + interval '1 hour', $4, $5)`,
        [source, extra.id ?? 'x', extra.url ?? null, extra.postedBy ?? null, extra.capacity ?? null],
      );
    await assert.rejects(insert('blast', {}), 'a shared event needs posted_by');
    await assert.rejects(insert('blast', { postedBy: 'Club', capacity: 5 }), 'no capacity on shared events');
    await assert.rejects(insert('blast', { postedBy: 'Club', url: 'http://x.com' }), 'https only');
    await assert.rejects(insert('stanford_events', { url: 'https://events.stanford.edu/x', postedBy: 'Club' }), 'posted_by only on shared events');
    await assert.rejects(insert('stanford_events', {}), 'imported events still need a link');
    await assert.rejects(insert('party', { postedBy: 'Club' }), 'unknown source');
  });

  test('shared events show up with who posted them, and nobody can sign up', async () => {
    const ctx = await setup();
    await saveSharedEvents(ctx.db, ok([blast({ startsAt: '2026-11-12T18:30:00-08:00', endsAt: '2026-11-12T20:00:00-08:00' })]), { now: NOW });
    const [{ id }] = await ctx.db.query("select id from events where source = 'blast'");
    const detail = await getEventDetail(ctx.db, id, ctx.as('student'), { now: NOW });
    assert.equal(detail.postedBy, 'Gaming Club');
    assert.equal(detail.canManage, false);
    assert.deepEqual(await signUp(ctx.db, ctx.as('student'), id, { now: NOW }), { ok: false, reason: 'imported' });
    const upcoming = await listUpcomingEvents(ctx.db, { now: NOW, origin: 'stanford' });
    assert.ok((Array.isArray(upcoming) ? upcoming : upcoming.events).some((e) => e.id === id));
    assert.equal(isShared('blast') && isImported('blast'), true);
    assert.equal(SOURCE_LABELS.careerhub, 'CareerHub');
  });

  test('the daily import never removes shared events', async () => {
    const ctx = await setup();
    await saveSharedEvents(ctx.db, ok([blast({ startsAt: '2026-11-14T18:30:00-08:00', endsAt: '2026-11-14T20:00:00-08:00' })]), { now: NOW });
    await saveImportedEvents(ctx.db, 'stanford_events', [], { now: NOW, windowStart: new Date('2026-11-09T08:00:00Z') });
    const [{ n }] = await ctx.db.query("select count(*)::int as n from events where source = 'blast'");
    assert.equal(n, 1);
  });
});

describe('sign-up deadline in a pasted list', () => {
  test('optional, with its offset, before the event ends', () => {
    assert.equal(ok([blast()])[0].signupDeadline, null);
    assert.deepEqual(ok([blast({ signupDeadline: '2026-11-30T17:00:00-08:00' })])[0].signupDeadline, new Date('2026-12-01T01:00:00Z'));
    assert.equal(parseSharedEvents([blast({ signupDeadline: 'Nov 30' })]).ok, false);
    assert.equal(parseSharedEvents([blast({ signupDeadline: '2026-12-02T20:00:00-08:00' })]).ok, false);
  });

  test('saved, updated, and the database refuses one after the event ends', async () => {
    const ctx = await setup();
    await saveSharedEvents(ctx.db, ok([blast({ signupDeadline: '2026-11-30T17:00:00-08:00' })]), { now: NOW });
    await saveSharedEvents(ctx.db, ok([blast({ signupDeadline: '2026-11-29T17:00:00-08:00' })]), { now: NOW });
    const [row] = await ctx.db.query("select id, signup_deadline from events where source = 'blast'");
    assert.deepEqual(new Date(row.signup_deadline), new Date('2026-11-30T01:00:00Z'));
    await assert.rejects(ctx.db.query("update events set signup_deadline = ends_at + interval '1 hour' where id = $1", [row.id]));
  });
});
