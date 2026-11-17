import { test } from 'node:test';
import assert from 'node:assert/strict';

import { dayHeading, formatTime, formatWhen, rideBy, rideTitle } from '../../lib/rideshare/format.js';

test('date and time in the design-system format, Pacific', () => {
  assert.equal(formatWhen(new Date('2026-11-13T02:00:00Z')), 'Thu, Nov 12 · 6:00 pm');
  assert.equal(formatWhen(new Date('2026-11-13T02:00:00Z'), 15), 'Thu, Nov 12 · 6:00 pm (±15 min)');
  assert.equal(formatTime(new Date('2026-11-12T08:05:00Z')), '12:05 am');
  assert.equal(formatTime(new Date('2026-11-12T20:00:00Z')), '12:00 pm');
  assert.equal(formatTime(new Date('2026-07-01T14:30:00Z')), '7:30 am', 'daylight time');
});

test('day headings: Today, Tomorrow, then the date', () => {
  const now = new Date('2026-11-17T20:00:00Z'); // Tue, Nov 17, noon Pacific
  assert.equal(dayHeading('2026-11-17', now), 'Today');
  assert.equal(dayHeading('2026-11-18', now), 'Tomorrow');
  assert.equal(dayHeading('2026-11-19', now), 'Thu, Nov 19');
});

test('ride titles and who posted', () => {
  assert.equal(rideTitle({ destination: 'SFO', airport: 'SFO', direction: 'to_airport' }), 'To SFO airport');
  assert.equal(rideTitle({ destination: 'GSB campus', airport: 'SJC', direction: 'from_airport' }), 'From SJC airport');
  assert.equal(rideTitle({ destination: 'Tahoe', airport: null, direction: null }), 'To Tahoe');
  assert.equal(rideBy({ organizerName: 'Jordan L.', transport: 'own_car' }), 'Jordan L. driving');
  assert.equal(rideBy({ organizerName: 'Jordan L.', transport: null }), 'Posted by Jordan L.');
});
