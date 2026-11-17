// The Announcements rules and formats, without a database.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DAY_MS, LIMITS, canManageAnnouncement, canPost, canPostFor, parseId, parsePage, postingLimitProblem,
  validateAnnouncement,
} from '../../lib/announcements/rules.ts';
import { excerpt, formatFollowers, formatPosted, greeting, shortName } from '../../lib/announcements/format.ts';
import { noticeFor } from '../../lib/announcements/notices.ts';

const student = { id: 1, role: 'student' as const };
const leader = { id: 2, role: 'group_leader' as const };
const admin = { id: 3, role: 'admin' as const };

describe('permissions', () => {
  test('group leaders and admins post, students and signed-out visitors do not', () => {
    assert.equal(canPost(student), false);
    assert.equal(canPost(null), false);
    assert.equal(canPost(leader), true);
    assert.equal(canPost(admin), true);
  });

  test('canPostFor: leaders and admins for any real group id, for now', () => {
    assert.equal(canPostFor(student, 1), false);
    assert.equal(canPostFor(leader, 1), true);
    assert.equal(canPostFor(admin, 99), true);
    assert.equal(canPostFor(admin, 0), false);
    assert.equal(canPostFor(admin, Number.NaN), false);
  });

  test('the author or an admin manages an announcement', () => {
    assert.equal(canManageAnnouncement(leader, { authorId: leader.id }), true);
    assert.equal(canManageAnnouncement(leader, { authorId: 99 }), false);
    assert.equal(canManageAnnouncement(student, { authorId: 99 }), false);
    assert.equal(canManageAnnouncement(admin, { authorId: 99 }), true);
    assert.equal(canManageAnnouncement(null, { authorId: 99 }), false);
  });

  test("an announcement whose author deleted their account is admin-only", () => {
    assert.equal(canManageAnnouncement(leader, { authorId: null }), false);
    assert.equal(canManageAnnouncement(admin, { authorId: null }), true);
  });
});

describe('validation', () => {
  test('trims, keeps line breaks and reads the pinned checkbox', () => {
    const r = validateAnnouncement({ title: '  Coffee chats  ', body: 'Line one\r\nLine two\n', pinned: 'on' });
    assert.deepEqual(r, { ok: true, value: { title: 'Coffee chats', body: 'Line one\nLine two', pinned: true } });
    const unpinned = validateAnnouncement({ title: 'A', body: 'B' });
    assert.equal(unpinned.ok && unpinned.value.pinned, false);
  });

  test('title and body are required', () => {
    assert.deepEqual(validateAnnouncement({ title: ' ', body: '' }), {
      ok: false,
      errors: { title: 'Enter a title.', body: 'Write the announcement.' },
    });
  });

  test('length limits, counted after trimming', () => {
    const ok = validateAnnouncement({ title: 'x'.repeat(LIMITS.titleMax), body: 'y'.repeat(LIMITS.bodyMax) });
    assert.equal(ok.ok, true);
    const tooLong = validateAnnouncement({ title: 'x'.repeat(LIMITS.titleMax + 1), body: 'y'.repeat(LIMITS.bodyMax + 1) });
    assert.equal(tooLong.ok, false);
    if (!tooLong.ok) {
      assert.equal(tooLong.errors.title, 'Keep the title to 120 characters or fewer.');
      assert.equal(tooLong.errors.body, "Keep it to 5,000 characters or fewer. It's 5,001 now.");
    }
  });

  test('phone numbers are refused (no phone numbers stored anywhere)', () => {
    const r = validateAnnouncement({ title: 'Call us', body: 'Text 650-555-0123 to join.' });
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.errors.body ?? '', /Remove the phone number/);
    // Times, dates and room numbers are fine.
    assert.equal(validateAnnouncement({ title: 'Tasting', body: 'Thu, Nov 12 · 6:00–8:00 pm, room 102.' }).ok, true);
  });

  test('ids and pages from the URL', () => {
    assert.equal(parseId('12'), 12);
    for (const bad of ['0', '-1', '1.5', 'abc', '', '99999999999', undefined]) assert.equal(parseId(bad), null);
    assert.equal(parsePage(undefined), 1);
    assert.equal(parsePage('3'), 3);
    assert.equal(parsePage('nope'), 1);
    assert.equal(parsePage('5000'), LIMITS.maxPage);
  });
});

describe('daily posting limit', () => {
  const now = new Date('2026-11-12T20:00:00Z');
  const when = (d: Date) => d.toISOString();

  test('under the limit, no problem', () => {
    assert.equal(postingLimitProblem({ count: 0, oldest: null }, now, when), null);
    assert.equal(postingLimitProblem({ count: LIMITS.perDay - 1, oldest: now }, now, when), null);
  });

  test('at the limit, says when they can post again', () => {
    const oldest = new Date(now.getTime() - 5 * 60 * 60 * 1000);
    assert.equal(
      postingLimitProblem({ count: LIMITS.perDay, oldest }, now, when),
      `You've posted 10 announcements in the last 24 hours, the most we allow. Try again after ${when(new Date(oldest.getTime() + DAY_MS))}.`,
    );
  });
});

describe('formats', () => {
  const now = new Date('2026-11-12T20:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);

  test('relative times from the writing guide', () => {
    assert.equal(formatPosted(ago(10_000), now), 'just now');
    assert.equal(formatPosted(ago(5 * 60_000), now), '5 min ago');
    assert.equal(formatPosted(ago(2 * 3600_000), now), '2 h ago');
    assert.equal(formatPosted(ago(30 * 3600_000), now), 'yesterday');
    assert.equal(formatPosted(ago(3 * DAY_MS), now), '3 days ago');
    assert.equal(formatPosted(ago(9 * DAY_MS), now), 'Tue, Nov 3');
  });

  test('names, followers, greetings and excerpts', () => {
    assert.equal(shortName('Jordan Lee'), 'Jordan L.');
    assert.equal(shortName('Cher'), 'Cher');
    assert.equal(formatFollowers(0), 'No followers yet');
    assert.equal(formatFollowers(1), '1 follower');
    assert.equal(formatFollowers(1200), '1,200 followers');
    assert.equal(greeting(new Date('2026-11-12T17:00:00Z')), 'Good morning'); // 9 am Pacific
    assert.equal(greeting(new Date('2026-11-12T22:00:00Z')), 'Good afternoon'); // 2 pm
    assert.equal(greeting(new Date('2026-11-13T04:00:00Z')), 'Good evening'); // 8 pm
    assert.equal(excerpt('Short and sweet.'), 'Short and sweet.');
    const long = excerpt('word '.repeat(100), 50);
    assert.ok(long.length <= 51 && long.endsWith('…'), long);
  });

  test('notices: known codes and refusals only', () => {
    assert.equal(noticeFor('posted')?.title, 'Announcement posted');
    assert.equal(noticeFor('cannot_manage')?.variant, 'error');
    assert.equal(noticeFor('toString'), null);
    assert.equal(noticeFor(['posted']), null);
  });
});
