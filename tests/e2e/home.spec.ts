// Home's Academics panel (#141): the course search and the shortcuts open the
// catalog with the matching filters already on. a11y.spec.ts scans Home and
// the catalog in desktop, dark and phone.

import { expect, test } from '@playwright/test';
import { authFile, ready } from './helpers.ts';

test.use({ storageState: authFile('student') });

const count = (page: import('@playwright/test').Page) => page.locator('#catalog-results [aria-live="polite"]');

test('searching courses from Home opens the catalog with that search', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const panel = page.getByRole('region', { name: 'Plan your courses' });
  await panel.getByLabel('Search courses by code, title or professor').fill('startup garage');
  await panel.getByRole('button', { name: 'Search' }).click();

  await expect(page).toHaveURL(/\/academics\?q=startup\+garage$/);
  await ready(page);
  await expect(page.locator('#q')).toHaveValue('startup garage');
  await expect(count(page)).toHaveText(/^2 of \d+ courses$/);
  await expect(page.locator('#catalog-results')).toContainText('STRAMGT 356');
});

test('the startup shortcut opens the Entrepreneurship topic', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.getByRole('link', { name: 'Startup and entrepreneurship courses' }).click();

  await expect(page).toHaveURL(/\/academics\?filter=startups$/);
  await ready(page);
  const topics = page.getByRole('button', { name: 'Topic: Entrepreneurship' });
  await expect(topics).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#catalog-results')).toContainText('Startup Garage');
  await expect(page.locator('#catalog-results')).not.toContainText('Financial Accounting');

  // Turning it off shows every course again.
  await topics.click();
  await page.getByRole('button', { name: 'Any topic' }).click();
  await expect(page.getByRole('button', { name: 'Topics' })).toHaveAttribute('aria-pressed', 'false');
  const [shown, total] = (await count(page).textContent())!.match(/\d+/g)!;
  expect(shown).toBe(total);
});

test('the no-cold-call shortcut turns on that filter', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.getByRole('link', { name: 'Courses with no cold-call mentions' }).click();

  await expect(page).toHaveURL(/\/academics\?filter=no-cold-calls$/);
  await ready(page);
  await expect(page.getByRole('button', { name: 'No cold-call mentions' })).toHaveAttribute('aria-pressed', 'true');
});
