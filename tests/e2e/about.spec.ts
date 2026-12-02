// The public /about page: open without signing in, the module tabs work from
// the keyboard (WAI-ARIA tabs pattern), the selected module is kept in the
// URL, and every module panel passes axe, not only the one shown on load.
// a11y.spec.ts scans the page as it loads in desktop, dark and phone.

import { expect, test } from '@playwright/test';
import { blocking, ready, scan } from './helpers.ts';

const MODULES = ['Announcements', 'Academics', 'Events', 'Marketplace', 'Rideshare'];

test('a signed-out visitor can read /about without being sent to sign in', async ({ page }) => {
  await page.goto('/about');
  await ready(page);
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your two years at the GSB');
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
});

test('arrow keys, Home and End move between module tabs and show the matching panel', async ({ page }) => {
  await page.goto('/about');
  await ready(page);
  const tab = (name: string) => page.getByRole('tab', { name });
  await tab('Announcements').focus();

  await page.keyboard.press('ArrowRight');
  await expect(tab('Academics')).toBeFocused();
  await expect(tab('Academics')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Academics' })).toBeVisible();
  await expect(page.getByRole('tabpanel', { name: 'Announcements' })).toBeHidden();
  await expect(page).toHaveURL(/module=academics/);

  await page.keyboard.press('End');
  await expect(tab('Rideshare')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Announcements')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tab('Rideshare')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tab('Announcements')).toBeFocused();

  // One tab stop for the whole tab list: Tab leaves it for the panel.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tabpanel', { name: 'Announcements' })).toBeFocused();
});

test('?module= opens that module on load', async ({ page }) => {
  await page.goto('/about?module=rideshare');
  await ready(page);
  await expect(page.getByRole('tab', { name: 'Rideshare' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Rideshare' })).toBeVisible();
});

test('every module panel has no serious or critical axe violations', async ({ page }) => {
  test.slow(); // five axe scans in one test
  await page.goto('/about');
  await ready(page);
  for (const name of MODULES) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tabpanel', { name })).toBeVisible();
    expect(blocking(await scan(page)), name).toEqual([]);
  }
});
