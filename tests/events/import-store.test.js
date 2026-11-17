// The importer against a real Postgres (PGlite, in memory): migrations 002
// and 003, upsert by (source, external_id), removal, a whole run from
// fixtures with one source failing, and how imported events behave in Events.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { listMigrations, migrate } from '../../lib/db/migrate.ts';
import { form, makeEvent, setup } from './helpers.js';
import { saveImportedEvents } from '../../lib/events/import/store.ts';
import { runImport, summaryLine } from '../../lib/events/import/run.ts';
import { getEventDetail, listEventsInRange, listUpcomingEvents } from '../../lib/events/queries.ts';
import { cancelEvent, leave, removeEvent, signUp, updateEvent } from '../../lib/events/mutations.ts';
import { seedEvents } from '../../lib/events/seed.ts';
import { fixtureClient, GSB_ROUTES, LOCALIST_ROUTES, NOW } from './import-fixtures.js';

const HOUR = 60 * 60 * 1000;
const windowStart = new Date('2026-11-13T08:00:00Z'); // Pacific midnight, Fri, Nov 13

/** An imported event as a source returns it. */
const imported = (o = {}) => ({
  source: 'stanford_events',
  externalId: 'x1',
  externalUrl: 'https://events.stanford.edu/event/x1',
  title: 'Imported talk',
  startsAt: new Date(NOW.getTime() + 24 * HOUR),
  endsAt: new Date(NOW.getTime() + 25 * HOUR),
  location: 'CEMEX Auditorium',
  description: 'A talk.',
  status: 'scheduled',
  category: 'academic',
  ...o,
});

const rows = (db, source) =>
  db.query('select external_id, title, starts_at, last_imported_at from events where source = $1 order by external_id', [source]);

describe('migration 002', () => {
  test('existing events are gsb_os; imported ones need an id and a link, and never a capacity or organizer', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    assert.equal((await ctx.db.query('select source from events where id = $1', [id]))[0].source, 'gsb_os');

    const insert = (cols, vals) =>
      ctx.db.query(
        `insert into events (title, category, starts_at, ends_at, ${cols}) values ('T', 'social', now(), now() + interval '1 hour', ${vals})`,
      );
    await assert.rejects(insert('source', "'stanford_events'")); // no external id
    await assert.rejects(insert('source, external_id, external_url, capacity', "'gsb_site', 'a', 'https://x', 10"));
    await assert.rejects(insert('source, external_id, external_url', "'somewhere', 'a', 'https://x'"));
    await assert.rejects(insert('external_id', "'a'")); // gsb_os events have no external id
    await insert('source, external_id, external_url', "'gsb_site', 'a', 'https://x'");
    await assert.rejects(insert('source, external_id, external_url', "'gsb_site', 'a', 'https://y'")); // unique per source
    await insert('source, external_id, external_url', "'stanford_events', 'a', 'https://x'"); // same id, other source
    await ctx.db.close();
  });
});

describe('migration 003: links must be https (issue #57)', () => {
  test('the database refuses http:, javascript: and other links that are not https', async () => {
    const ctx = await setup();
    const insert = (id, url) =>
      ctx.db.query(
        `insert into events (title, category, starts_at, ends_at, source, external_id, external_url)
         values ('T', 'academic', now(), now() + interval '1 hour', 'stanford_events', $1, $2)`,
        [id, url],
      );
    await assert.rejects(insert('a', 'http://events.stanford.edu/event/a'));
    await assert.rejects(insert('b', 'javascript:alert(1)'));
    await assert.rejects(insert('c', 'HTTPS://events.stanford.edu/event/c'));
    await assert.rejects(insert('d', ''));
    await insert('e', 'https://events.stanford.edu/event/e');
    await ctx.db.close();
  });

  test('applies to a database that already has an imported event with an http link, by deleting that event', async () => {
    const db = wrapPglite(new PGlite());
    const all = listMigrations();
    const before = all.filter((m) => !m.name.endsWith('/003_external_url_https.sql'));
    assert.equal(before.length, all.length - 1);
    await migrate(db, before);
    const add = (id, url) =>
      db.query(
        `insert into events (title, category, starts_at, ends_at, source, external_id, external_url)
         values ($1, 'academic', now(), now() + interval '1 hour', 'gsb_site', $1, $2)`,
        [id, url],
      );
    await add('old-http', 'http://www.gsb.stanford.edu/events/a');
    await add('fine', 'https://www.gsb.stanford.edu/events/b');
    await migrate(db, all);
    assert.deepEqual((await db.query('select external_id from events')).map((r) => r.external_id), ['fine']);
    await db.close();
  });
});

describe('saving imported events', () => {
  test('upserts by (source, external_id): a second run updates instead of duplicating', async () => {
    const ctx = await setup();
    const opts = { now: NOW, windowStart };
    assert.deepEqual(await saveImportedEvents(ctx.db, 'stanford_events', [imported()], opts), { added: 1, updated: 0, removed: 0 });
    const later = new Date(NOW.getTime() + HOUR);
    const moved = imported({ title: 'Imported talk (moved)', startsAt: new Date(NOW.getTime() + 48 * HOUR), endsAt: new Date(NOW.getTime() + 49 * HOUR) });
    assert.deepEqual(
      await saveImportedEvents(ctx.db, 'stanford_events', [moved], { now: later, windowStart }),
      { added: 0, updated: 1, removed: 0 },
    );
    const [row] = await rows(ctx.db, 'stanford_events');
    assert.equal(row.title, 'Imported talk (moved)');
    assert.equal(new Date(row.last_imported_at).getTime(), later.getTime());
    assert.equal((await rows(ctx.db, 'stanford_events')).length, 1);
    await ctx.db.close();
  });

  test('removes events that disappeared from their source, but keeps past ones, other sources and GSB OS events', async () => {
    const ctx = await setup();
    const opts = { now: NOW, windowStart };
    const club = await makeEvent(ctx);
    const past = imported({ externalId: 'past', startsAt: new Date('2026-11-10T18:00:00Z'), endsAt: new Date('2026-11-10T19:00:00Z') });
    await saveImportedEvents(ctx.db, 'stanford_events', [imported(), imported({ externalId: 'x2' }), past], opts);
    await saveImportedEvents(ctx.db, 'gsb_site', [imported({ source: 'gsb_site', externalId: '/events/a' })], opts);

    // Next run: x2 is gone from events.stanford.edu; "past" is no longer listed because it's over.
    assert.deepEqual(await saveImportedEvents(ctx.db, 'stanford_events', [imported()], opts), { added: 0, updated: 1, removed: 1 });
    assert.deepEqual((await rows(ctx.db, 'stanford_events')).map((r) => r.external_id), ['past', 'x1']);
    assert.equal((await rows(ctx.db, 'gsb_site')).length, 1);
    assert.equal((await ctx.db.query('select count(*)::int as n from events where id = $1', [club]))[0].n, 1);

    // An empty, successful run removes everything upcoming from that source.
    assert.deepEqual(await saveImportedEvents(ctx.db, 'stanford_events', [], opts), { added: 0, updated: 0, removed: 1 });
    await ctx.db.close();
  });
});

/** The fixture client, with live.stanford.edu disallowed as its robots.txt does. */
function client(overrides = {}) {
  const c = fixtureClient({ ...LOCALIST_ROUTES, ...GSB_ROUTES, ...overrides });
  c.isAllowed = async (url) => !url.startsWith('https://live.stanford.edu/');
  return c;
}

describe('a whole import run', () => {
  test('imports both sources, skips the duplicate, reports Stanford Live as skipped', async () => {
    const ctx = await setup();
    const lines = [];
    const summary = await runImport(ctx.db, { now: NOW, client: client(), log: (l) => lines.push(l) });
    const by = Object.fromEntries(summary.sources.map((s) => [s.source, s]));

    assert.equal(by.stanford_events.status, 'ok');
    assert.equal(by.stanford_events.fetched, 10);
    assert.equal(by.stanford_events.imported, 6);
    assert.equal(by.stanford_events.added, 6);

    // Kanishka Narayan is on both sites at the same time: only the events.stanford.edu copy.
    assert.equal(by.gsb_site.status, 'ok');
    assert.equal(by.gsb_site.duplicates, 1);
    assert.equal(by.gsb_site.imported, 8);
    const kanishka = await ctx.db.query("select source from events where title like 'A Conversation with Kanishka%'");
    assert.deepEqual(kanishka.map((r) => r.source), ['stanford_events']);

    assert.equal(by.stanford_live.status, 'skipped');
    assert.match(by.stanford_live.note, /robots\.txt disallows/);

    assert.ok(lines.includes('stanford_events: ok · 6 imported (6 added, 0 updated, 0 removed)'), lines.join('\n'));
    assert.ok(
      lines.includes(
        'gsb_site: ok · 8 imported (8 added, 0 updated, 0 removed) · 1 already on stanford_events · ' +
          '2 links off www.gsb.stanford.edu replaced by the events listing',
      ),
      lines.join('\n'),
    );
    assert.equal(by.stanford_events.badLinks, 0);
    assert.equal(by.gsb_site.badLinks, 2);
    // Every saved link is https on its own source's site.
    const links = await ctx.db.query("select source, external_url from events where source <> 'gsb_os'");
    for (const { source, external_url: url } of links) {
      const host = new URL(url).host;
      assert.ok(url.startsWith('https://'), url);
      assert.ok(source === 'stanford_events' ? host === 'events.stanford.edu' : host === 'www.gsb.stanford.edu', url);
    }
    assert.ok(lines.some((l) => l.startsWith('stanford_live: skipped · robots.txt disallows')));

    // Running again changes nothing but the timestamps.
    const again = await runImport(ctx.db, { now: NOW, client: client(), log: () => {} });
    assert.deepEqual(again.sources.map((s) => [s.source, s.added, s.updated, s.removed]), [
      ['stanford_events', 0, 6, 0], ['gsb_site', 0, 8, 0], ['stanford_live', 0, 0, 0],
    ]);
    await ctx.db.close();
  });

  test('one source failing does not stop the others, and its events stay as they were', async () => {
    const ctx = await setup();
    await runImport(ctx.db, { now: NOW, client: client(), log: () => {} });
    const before = (await rows(ctx.db, 'gsb_site')).length;

    const broken = client({ 'https://www.gsb.stanford.edu/events': new Error('HTTP 503 from https://www.gsb.stanford.edu/events') });
    const summary = await runImport(ctx.db, { now: NOW, client: broken, log: () => {} });
    const [stanford, gsb] = summary.sources;
    assert.equal(stanford.status, 'ok');
    assert.equal(stanford.updated, 6);
    assert.equal(gsb.status, 'failed');
    assert.equal(summaryLine(gsb), 'gsb_site: failed · HTTP 503 from https://www.gsb.stanford.edu/events');
    assert.equal((await rows(ctx.db, 'gsb_site')).length, before);
    await ctx.db.close();
  });

  test('if events.stanford.edu fails, the GSB website still dedupes against its last good run', async () => {
    const ctx = await setup();
    await runImport(ctx.db, { now: NOW, client: client(), log: () => {} });
    const broken = client({ [Object.keys(LOCALIST_ROUTES)[0]]: new Error('timeout') });
    const summary = await runImport(ctx.db, { now: NOW, client: broken, log: () => {} });
    assert.equal(summary.sources[0].status, 'failed');
    assert.equal(summary.sources[1].duplicates, 1);
    assert.equal((await ctx.db.query("select count(*)::int as n from events where title like 'A Conversation with Kanishka%'"))[0].n, 1);
    await ctx.db.close();
  });
});

describe('the summary line counts links that were not on the source site', () => {
  test('skipped on events.stanford.edu, replaced on the GSB website', () => {
    const base = { status: 'ok', fetched: 9, imported: 5, added: 5, updated: 0, removed: 0 };
    assert.equal(
      summaryLine({ ...base, source: 'stanford_events', badLinks: 1 }),
      'stanford_events: ok · 5 imported (5 added, 0 updated, 0 removed) · 1 skipped for a link off events.stanford.edu',
    );
    assert.equal(
      summaryLine({ ...base, source: 'gsb_site', badLinks: 1 }),
      'gsb_site: ok · 5 imported (5 added, 0 updated, 0 removed) · 1 link off www.gsb.stanford.edu replaced by the events listing',
    );
    assert.equal(summaryLine({ ...base, source: 'gsb_site', badLinks: 0 }), 'gsb_site: ok · 5 imported (5 added, 0 updated, 0 removed)');
  });
});

describe('imported events in Events', () => {
  async function withImported() {
    const ctx = await setup();
    await saveImportedEvents(ctx.db, 'stanford_events', [imported()], { now: NOW, windowStart });
    const [{ id }] = await ctx.db.query("select id from events where source = 'stanford_events'");
    const club = await makeEvent(ctx, { startsAt: new Date(NOW.getTime() + 24 * HOUR) });
    return { ...ctx, id, club };
  }

  test('no sign-up, leaving, editing or cancelling, even for admins; admins can still remove them', async () => {
    const ctx = await withImported();
    assert.deepEqual(await signUp(ctx.db, ctx.as('student'), ctx.id, { now: NOW }), { ok: false, reason: 'imported' });
    assert.deepEqual(await leave(ctx.db, ctx.as('student'), ctx.id, { now: NOW }), { ok: false, reason: 'imported' });
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('admin'), ctx.id, form(), { now: NOW }), { ok: false, refusal: 'imported' });
    assert.deepEqual(await cancelEvent(ctx.db, ctx.as('admin'), ctx.id, { now: NOW }), { ok: false, refusal: 'imported' });
    assert.deepEqual(await removeEvent(ctx.db, ctx.as('leader'), ctx.id), { ok: false, refusal: 'cannot_remove' });
    assert.deepEqual(await removeEvent(ctx.db, ctx.as('admin'), ctx.id), { ok: true, title: 'Imported talk' });
    await ctx.db.close();
  });

  test('the event page gets the source and link, and nobody can manage it', async () => {
    const ctx = await withImported();
    const e = await getEventDetail(ctx.db, ctx.id, ctx.as('admin'), { now: NOW });
    assert.equal(e.source, 'stanford_events');
    assert.equal(e.externalUrl, 'https://events.stanford.edu/event/x1');
    assert.equal(e.lastImportedAt.getTime(), NOW.getTime());
    assert.equal(e.canManage, false);
    assert.equal(e.capacity, null);
    await ctx.db.close();
  });

  test('the source filter: all, group events, Stanford calendars', async () => {
    const ctx = await withImported();
    const titles = async (origin) => (await listUpcomingEvents(ctx.db, { now: NOW, origin })).map((e) => e.source);
    assert.deepEqual((await titles(null)).sort(), ['gsb_os', 'stanford_events']);
    assert.deepEqual(await titles('groups'), ['gsb_os']);
    assert.deepEqual(await titles('stanford'), ['stanford_events']);
    const range = { start: windowStart, end: new Date(windowStart.getTime() + 7 * 24 * HOUR) };
    assert.deepEqual((await listEventsInRange(ctx.db, { ...range, origin: 'stanford' })).map((e) => e.externalUrl), [
      'https://events.stanford.edu/event/x1',
    ]);
    assert.deepEqual(
      (await listUpcomingEvents(ctx.db, { now: NOW, origin: 'groups', category: 'academic' })).length,
      0,
    );
    await ctx.db.close();
  });

  test('re-seeding replaces GSB OS events only', async () => {
    const ctx = await withImported();
    await seedEvents(ctx.db, { now: NOW });
    const counts = await ctx.db.query('select source, count(*)::int as n from events group by source order by source');
    assert.deepEqual(counts, [{ source: 'gsb_os', n: 5 }, { source: 'stanford_events', n: 1 }]);
    await ctx.db.close();
  });
});
