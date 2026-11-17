// Category rules for imported events (lib/events/import/categories.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { categorize, RULES } from '../../lib/events/import/categories.js';

const cat = (title, extra = {}) => categorize({ title, source: 'stanford_events', ...extra }).category;

describe('category rules', () => {
  test('are checked in the documented order: sports, social, career, academic', () => {
    assert.deepEqual(RULES.map((r) => r.category), ['sports', 'social', 'career', 'academic']);
  });

  test('athletics are sports', () => {
    assert.equal(cat('Stanford vs. Cal: Big Game watch'), 'sports');
    assert.equal(cat('GSB soccer tournament'), 'sports');
    assert.equal(cat('Sunrise yoga'), 'sports');
    assert.equal(cat('Something', { types: ['Fitness/Recreational Sport'] }), 'sports');
    assert.equal(cat('Open practice', { departments: ['Stanford Athletics'] }), 'sports');
  });

  test('performances are social, and everything from Stanford Live is', () => {
    assert.equal(cat('Jazz concert on the lawn'), 'social');
    assert.equal(cat('Film screening and discussion'), 'social');
    assert.equal(cat('Alumni reception', { types: ['Social Event/Reception'] }), 'social');
    assert.equal(cat('An evening with the Kronos Quartet', { types: ['Performance'] }), 'social');
    assert.equal(categorize({ title: 'Yo-Yo Ma', source: 'stanford_live' }).category, 'social');
  });

  test('recruiting, careers and entrepreneurship are career', () => {
    assert.equal(cat('Consulting recruiting info session'), 'career');
    assert.equal(cat('Jump-Start Your Job Search - Virtual Career Series'), 'career');
    assert.equal(cat('International Students & Entrepreneurship: Best Practices'), 'career');
    assert.equal(cat('A Conversation with Tarek Mansour, Kalshi Co-founder and CEO'), 'career');
    assert.equal(cat('Stanford GSB Investor Summit 2027'), 'career');
    assert.equal(cat('Lunch talk', { departments: ['Center for Entrepreneurial Studies, GSB'] }), 'career');
  });

  test('career wins over academic: an entrepreneurship conference is career', () => {
    assert.equal(cat('Entrepreneurship conference', { types: ['Conference/Symposium'] }), 'career');
  });

  test('lectures, conferences and deadlines are academic', () => {
    assert.equal(cat('2026 California Econometrics Conference in Honor of Guido Imbens'), 'academic');
    assert.equal(cat('Autumn Quarter: Course Withdrawal Deadline'), 'academic');
    assert.equal(cat('Exams'), 'academic');
    assert.equal(cat('Thanksgiving Recess | No Classes'), 'academic');
    assert.equal(cat('Anything', { types: ['Lecture/Presentation/Talk'] }), 'academic');
  });

  test('unclear events are academic', () => {
    assert.deepEqual(categorize({ title: 'Something happening', source: 'gsb_site' }), {
      category: 'academic',
      why: 'unclear, so academic',
    });
    assert.equal(cat('Photography exhibition', { types: ['Exhibition'] }), 'academic');
  });

  test('words match whole words only', () => {
    assert.equal(cat('Negotiation skills lab'), 'academic'); // not "ski"
    assert.equal(cat('Jobsite safety'), 'academic'); // not "jobs"
    assert.equal(cat('Community-Led Social Innovation in Times of Crisis'), 'academic'); // "social" alone isn't social
  });
});
