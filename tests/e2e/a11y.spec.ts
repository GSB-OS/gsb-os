// Runs axe (WCAG 2.2 AA) on every page of the shared app, signed in as each
// role that can see it. Each Playwright project repeats this: `desktop`
// (light), `dark` (prefers-color-scheme: dark) and `phone` (375px wide, where
// the page must not scroll sideways). A test fails on serious or critical
// violations; every finding is saved with the test as axe.json.

import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { ROLES, authFile, blocking, readIds, ready, scanAll, scrollsSideways, type Ids, type Role } from './helpers.ts';

type Route = { name: string; path: (ids: Ids) => string; roles: readonly (Role | 'signed-out')[] };

const ALL = ROLES;

const ROUTES: Route[] = [
  { name: 'sign in', path: () => '/sign-in', roles: ['signed-out'] },
  { name: 'privacy', path: () => '/privacy', roles: ['signed-out'] },
  { name: 'test sign-in', path: () => '/sign-in/test', roles: ['signed-out'] },
  { name: 'about', path: () => '/about', roles: ['signed-out', ...ALL] },
  { name: 'home', path: () => '/', roles: ALL },
  { name: 'announcements', path: () => '/announcements', roles: ALL },
  { name: 'academics catalog', path: () => '/academics', roles: ALL },
  { name: 'course page', path: () => '/academics/courses/stramgt-353', roles: ALL },
  { name: 'course planner', path: () => '/academics/planner', roles: ALL },
  { name: 'academic calendar', path: () => '/academics/calendar', roles: ['student'] },
  { name: 'events', path: () => '/events', roles: ALL },
  { name: 'event page', path: (ids) => `/events/${ids.eventId}`, roles: ALL },
  { name: 'calendar month', path: () => '/events/calendar?view=month', roles: ALL },
  { name: 'calendar week', path: () => '/events/calendar?view=week', roles: ALL },
  { name: 'my events', path: () => '/events/mine', roles: ALL },
  { name: 'new event', path: () => '/events/new', roles: ['leader', 'admin'] },
  { name: 'marketplace grid', path: () => '/marketplace', roles: ALL },
  { name: 'new listing', path: () => '/marketplace/new', roles: ['student'] },
  { name: 'sample listing', path: (ids) => `/marketplace/${ids.sampleListingId}`, roles: ALL },
  { name: 'own listing', path: (ids) => `/marketplace/${ids.listingId}`, roles: ['student'] },
  { name: 'my listings', path: () => '/marketplace/mine', roles: ['student'] },
  { name: 'edit listing', path: (ids) => `/marketplace/${ids.listingId}/edit`, roles: ['student'] },
  { name: 'rideshare', path: () => '/rideshare', roles: ALL },
];

for (const route of ROUTES) {
  for (const role of route.roles) {
    test.describe(`${route.name} as ${role}`, () => {
      if (role !== 'signed-out') test.use({ storageState: authFile(role) });

      test(`${route.name} (${role}) has no serious or critical axe violations`, async ({ page }, testInfo) => {
        const path = route.path(readIds());
        await page.goto(path);
        await ready(page);
        const { wcag: findings, bestPractice } = await scanAll(page);
        // Saved under test-results/ so the findings can be read after the run.
        const report = testInfo.outputPath('axe.json');
        fs.writeFileSync(report, JSON.stringify({ route: route.name, role, path, project: testInfo.project.name, findings, bestPractice }, null, 2));
        await testInfo.attach('axe.json', { path: report, contentType: 'application/json' });
        expect(blocking(findings)).toEqual([]);
        if (testInfo.project.name === 'phone') {
          expect(await scrollsSideways(page), `${path} scrolls sideways at 375px`).toBeLessThanOrEqual(0);
        }
      });
    });
  }
}
