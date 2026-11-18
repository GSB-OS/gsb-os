// The event page's "Back to ..." links (lib/events/backlink.js): they return
// to the Events view the student came from, with its filters, and never
// anywhere else.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_BACK, eventHref, parseBackParam } from '../../lib/events/backlink.js';

describe('parseBackParam', () => {
  test('no ?back goes to the upcoming list', () => {
    assert.deepEqual(parseBackParam(undefined), DEFAULT_BACK);
    assert.deepEqual(parseBackParam(''), DEFAULT_BACK);
    assert.deepEqual(parseBackParam(['/events/calendar']), DEFAULT_BACK);
    assert.deepEqual(DEFAULT_BACK, { href: '/events', label: 'Back to events' });
  });

  test('keeps the list filters and page', () => {
    assert.deepEqual(parseBackParam('/events?category=sports&from=stanford&after=1794000000000-12'), {
      href: '/events?category=sports&from=stanford&after=1794000000000-12',
      label: 'Back to events',
    });
  });

  test('keeps the calendar view, period and filters', () => {
    assert.deepEqual(parseBackParam('/events/calendar?view=week&date=2026-11-16&category=career&from=groups'), {
      href: '/events/calendar?view=week&date=2026-11-16&category=career&from=groups',
      label: 'Back to calendar',
    });
    assert.deepEqual(parseBackParam('/events/calendar'), { href: '/events/calendar', label: 'Back to calendar' });
  });

  test('My events', () => {
    assert.deepEqual(parseBackParam('/events/mine'), { href: '/events/mine', label: 'Back to My events' });
  });

  test('drops query keys a view does not use, and odd values', () => {
    assert.equal(parseBackParam('/events?category=sports&notice=removed&x=1').href, '/events?category=sports');
    assert.equal(parseBackParam('/events/mine?view=week').href, '/events/mine');
    assert.equal(parseBackParam('/events?category=%3Cscript%3E').href, '/events');
    assert.equal(parseBackParam('/events/calendar?view=week#top').href, '/events/calendar?view=week');
  });

  test('refuses other sites and other pages', () => {
    for (const value of [
      'https://evil.example/events',
      '//evil.example/events',
      '/\\evil.example/events',
      'javascript:alert(1)',
      'events',
      '/events/42',
      '/events/new',
      '/events/../account',
      '/marketplace',
      '/events' + '?category=sports'.repeat(40),
    ]) {
      assert.deepEqual(parseBackParam(value), DEFAULT_BACK, value);
    }
  });
});

describe('eventHref', () => {
  test('adds ?back only when it is not the default list', () => {
    assert.equal(eventHref(7, undefined), '/events/7');
    assert.equal(eventHref(7, '/events'), '/events/7');
    assert.equal(eventHref(7, '/events/calendar?view=week&date=2026-11-16'), '/events/7?back=%2Fevents%2Fcalendar%3Fview%3Dweek%26date%3D2026-11-16');
  });

  test('round-trips through parseBackParam', () => {
    const back = '/events?category=social&from=groups';
    const q = new URL(eventHref(7, back, { confirm: 'leave' }), 'http://x').searchParams;
    assert.equal(q.get('confirm'), 'leave');
    assert.equal(parseBackParam(q.get('back')).href, back);
  });
});
