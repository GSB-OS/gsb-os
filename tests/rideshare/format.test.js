import { test } from 'node:test';
import assert from 'node:assert/strict';

import { dayHeading, emailAllRiders, formatTime, formatWhen, mailto, rideBy, rideTitle } from '../../lib/rideshare/format.js';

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

test('mailto links percent-encode addresses so nobody can add hidden recipients', () => {
  assert.equal(mailto(['a@stanford.edu']), 'mailto:a%40stanford.edu');
  assert.equal(mailto(['a?cc=x@evil.com@stanford.edu']), 'mailto:a%3Fcc%3Dx%40evil.com%40stanford.edu');
  assert.equal(mailto(['a@stanford.edu'], { subject: 'Hi & bye' }), 'mailto:a%40stanford.edu?subject=Hi%20%26%20bye');
});

test('Email all riders starts with the ride and asks how to coordinate', () => {
  const ride = { destination: 'SFO', airport: 'SFO', direction: 'to_airport', departAt: new Date('2026-11-13T02:00:00Z') };
  const link = emailAllRiders(ride, ['a@stanford.edu', 'b@stanford.edu']);
  const url = new URL(link);
  assert.equal(url.protocol, 'mailto:');
  assert.equal(url.pathname, 'a%40stanford.edu,b%40stanford.edu');
  const subject = decodeURIComponent(link.match(/subject=([^&]*)/)[1]);
  const body = decodeURIComponent(link.match(/body=([^&]*)/)[1]);
  assert.equal(subject, 'To SFO airport · Thu, Nov 12 · 6:00 pm');
  assert.match(body, /^Hi all,\r\n\r\nWe're in the same ride on GSB OS: To SFO airport · Thu, Nov 12 · 6:00 pm\./);
  assert.match(body, /How would you like to coordinate on the day\? Reply all/);
  assert.match(body, /WhatsApp group/);
  assert.match(body, /GSB OS doesn't see it or store it\./);
  assert.doesNotMatch(body, /(?<!\r)\n/, 'every line break is CRLF');
  assert.doesNotMatch(body, /!/, 'no exclamation marks (voice and writing)');
});
