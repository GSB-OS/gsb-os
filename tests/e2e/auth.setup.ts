// Signs in as the seeded student, group leader and admin once, saving each
// browser state for the specs, and finds the ids the specs need: an event,
// a sample listing, and a listing the student creates so its edit page exists.

import fs from 'node:fs';
import { expect, test as setup, type Page } from '@playwright/test';
import { AUTH_DIR, EMAILS, IDS_FILE, ROLES, authFile, seedPassword, type Ids } from './helpers.ts';

async function signIn(page: Page, email: string) {
  await page.goto('/sign-in/test');
  await page.getByLabel('Stanford email').fill(email);
  await page.getByLabel('Password').fill(seedPassword());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
}

setup('sign in as each seeded role and find test ids', async ({ browser }) => {
  setup.setTimeout(180_000);
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  for (const role of ROLES) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signIn(page, EMAILS[role]);

    if (role === 'student') {
      await page.goto('/events');
      const eventHref = await page.locator('main a[href^="/events/"]').evaluateAll((links) =>
        links.map((a) => a.getAttribute('href') ?? '').find((h) => /^\/events\/\d+$/.test(h)),
      );
      expect(eventHref, 'the seed should create at least one event').toBeTruthy();

      await page.goto('/marketplace');
      const sampleHref = await page.locator('main a[href^="/marketplace/"]').evaluateAll((links) =>
        links.map((a) => a.getAttribute('href') ?? '').find((h) => /^\/marketplace\/\d+$/.test(h)),
      );
      // Marketplace moved to Postgres without sample listings. When there are
      // none, the student's own listing below stands in: the leader and admin
      // still see it as a buyer would.

      await page.goto('/marketplace/new');
      await page.getByLabel('Title').fill('Desk lamp, barely used');
      await page.getByLabel('Category').selectOption({ index: 1 });
      await page.getByLabel('Price').fill('15');
      await page.getByRole('button', { name: 'Create listing' }).click();
      await page.waitForURL(/\/marketplace\/\d+/);
      const listingId = new URL(page.url()).pathname.split('/')[2];

      const ids: Ids = {
        eventId: eventHref!.split('/')[2],
        sampleListingId: sampleHref ? sampleHref.split('/')[2] : listingId,
        listingId,
      };
      fs.writeFileSync(IDS_FILE, JSON.stringify(ids));
    }

    await context.storageState({ path: authFile(role) });
    await context.close();
  }
});
