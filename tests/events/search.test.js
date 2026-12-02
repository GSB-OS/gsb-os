// Search on /events: the ?q param, the patterns, and the query against a real
// Postgres in memory (PGlite).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, NOW, HOUR } from './helpers.js';
import { parseSearchParam, searchPatterns, SEARCH_MAX } from '../../lib/events/search.js';
import { listUpcomingEvents } from '../../lib/events/queries.ts';
import { parseBackParam } from '../../lib/events/backlink.js';

describe('parseSearchParam', () => {
  test('tidies spaces and control characters; null when empty or not a string', () => {
    assert.equal(parseSearchParam('  Founders \t\n  AI '), 'Founders AI');
    assert.equal(parseSearchParam(''), null);
    assert.equal(parseSearchParam('   '), null);
    assert.equal(parseSearchParam(undefined), null);
    assert.equal(parseSearchParam(['a', 'b']), null);
  });

  test('cut to SEARCH_MAX characters', () => {
    assert.equal(parseSearchParam('x'.repeat(500)).length, SEARCH_MAX);
  });
});

describe('searchPatterns', () => {
  test('one start-of-word pattern per word, lowercase, without punctuation or repeats', () => {
    assert.deepEqual(searchPatterns('“AI”, startup! ai'), ['\\mai', '\\mstartup']);
    assert.deepEqual(searchPatterns(null), []);
    assert.deepEqual(searchPatterns('!!! ...'), []);
  });

  test('regex characters inside a word are escaped', () => {
    assert.deepEqual(searchPatterns('node.js a+b'), ['\\mnode\\.js', '\\ma\\+b']);
  });

  test('at most six words', () => {
    assert.equal(searchPatterns('a b c d e f g h').length, 6);
  });
});

describe('listUpcomingEvents with a search', () => {
  async function fixture() {
    const ctx = await setup();
    const at = (h) => new Date(NOW.getTime() + h * HOUR);
    const groupId = Object.values(ctx.groups)[0];
    const [{ name: groupName }] = await ctx.db.query('select name from groups where id = $1', [groupId]);
    await makeEvent(ctx, { title: 'Entrepreneur alumni panel', category: 'career', startsAt: at(24) });
    await makeEvent(ctx, { title: 'AI Summit', category: 'career', startsAt: at(25) });
    const game = await makeEvent(ctx, { title: 'Board game night', startsAt: at(26) });
    await ctx.db.query('update events set description = $1, location = $2 where id = $3', [
      'He said it was fun. RSVP on Partiful.', 'Makers Space', game,
    ]);
    await makeEvent(ctx, { title: 'Group dinner', startsAt: at(27), groupId });
    await ctx.db.query(
      `insert into events (source, external_id, external_url, title, category, starts_at, ends_at, posted_by)
       values ('blast', 'b1', 'https://partiful.com/e/x', 'Fireside chat', 'career', $1, $2, 'Founders Club')`,
      [at(28), at(29)],
    );
    const find = async (search, o = {}) =>
      (await listUpcomingEvents(ctx.db, { now: NOW, search, ...o })).map((e) => e.title);
    return { find, groupName };
  }

  test('matches the title, description, place or host, at the start of a word', async () => {
    const { find, groupName } = await fixture();
    assert.deepEqual(await find('ai'), ['AI Summit']); // not "said"
    assert.deepEqual(await find('found'), ['Fireside chat']); // host "Founders Club"
    assert.deepEqual(await find('partiful'), ['Board game night']); // description
    assert.deepEqual(await find('makers'), ['Board game night']); // place
    assert.deepEqual(await find(groupName.split(' ')[0]), ['Group dinner']); // host group
  });

  test('every word must match; case does not matter', async () => {
    const { find } = await fixture();
    assert.deepEqual(await find('ENTREPRENEUR panel'), ['Entrepreneur alumni panel']);
    assert.deepEqual(await find('entrepreneur summit'), []);
  });

  test('works with the category filter; no search lists everything', async () => {
    const { find } = await fixture();
    assert.deepEqual(await find('ai', { category: 'sports' }), []);
    assert.equal((await find(null)).length, 5);
  });

  test('characters that mean something to SQL or regexes are just text', async () => {
    const { find } = await fixture();
    assert.deepEqual(await find("100% c++ (a [b' --"), []);
    assert.deepEqual(await find('%'), (await find(null)));
  });
});

describe('back links keep the search', () => {
  test('a tidy ?q is kept; anything else is dropped', () => {
    assert.equal(parseBackParam('/events?q=founder+AI&category=career').href, '/events?q=founder+AI&category=career');
    assert.equal(parseBackParam('/events?q=%20founder%20').href, '/events');
  });
});
