// Keyboard checks for the shared shell and Academics, and axe scans of
// states a page load doesn't show: open menus and forms with errors.

import { expect, test, type Page } from '@playwright/test';
import { authFile, blocking, ready, scan } from './helpers.ts';

test.use({ storageState: authFile('student') });

/** Presses Tab up to `max` times and returns the focused elements that show no focus ring. */
async function unringed(page: Page, max: number) {
  const missing = new Set<string>();
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el.tagName === 'NEXTJS-PORTAL') return null;
      // A ring on the element itself, or on a wrapper that shows it for the
      // element inside (custom radio labels, datetime fields).
      const ringed = (node: Element) => {
        const s = getComputedStyle(node);
        return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || /inset|0px 0px 0px [2-9]/.test(s.boxShadow);
      };
      const label = el.id ? document.querySelector(`label[for="${el.id}"]`) : null;
      const ok = ringed(el) || (label && ringed(label)) || (el.parentElement && ringed(el.parentElement));
      const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || '').trim().slice(0, 40);
      return ok ? null : `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''} "${name}"`;
    });
    if (info) missing.add(info);
  }
  return [...missing];
}

test.describe('desktop keyboard', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, 'desktop layout only');

  test('the first Tab reaches a skip link that moves focus to the main content', async ({ page }) => {
    await page.goto('/academics');
    await ready(page);
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
  });

  for (const path of ['/', '/academics', '/academics/courses/stramgt-353', '/academics/planner', '/events', '/events/calendar', '/marketplace', '/marketplace/new']) {
    test(`every focusable control on ${path} shows a focus ring`, async ({ page }) => {
      await page.goto(path);
      await ready(page);
      expect(await unringed(page, 40)).toEqual([]);
    });
  }

  test('the account menu opens and closes from the keyboard, and passes axe while open', async ({ page }) => {
    await page.goto('/academics');
    await ready(page);
    const summary = page.locator('.app-popover > summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeHidden();
    await expect(summary).toBeFocused();
  });

  test('catalog category tabs follow the tabs pattern: arrow keys move and select', async ({ page }) => {
    await page.goto('/academics');
    await ready(page);
    const all = page.getByRole('tab', { name: 'All' });
    await all.focus();
    await page.keyboard.press('ArrowRight');
    const core = page.getByRole('tab', { name: 'Core' });
    await expect(core).toBeFocused();
    await expect(core).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(all).toBeFocused();
    await expect(all).toHaveAttribute('aria-selected', 'true');
  });


  test('planner week view tabs follow the tabs pattern', async ({ page }) => {
    await page.goto('/academics/planner');
    await ready(page);
    const tabs = page.getByRole('tablist', { name: 'Quarter' }).getByRole('tab');
    const selected = page.getByRole('tablist', { name: 'Quarter' }).locator('[aria-selected="true"]');
    await selected.focus();
    const before = await selected.textContent();
    await page.keyboard.press('ArrowRight');
    await expect(selected).not.toHaveText(before ?? '');
    await expect(selected).toBeFocused();
    await page.keyboard.press('End');
    await expect(tabs.last()).toBeFocused();
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  });

  test('planner asks on the page before starting over, and Keep my plan returns focus', async ({ page }) => {
    await page.goto('/academics/planner');
    await ready(page);
    const startOver = page.getByRole('button', { name: 'Start over' });
    await startOver.focus();
    await page.keyboard.press('Enter');
    const confirm = page.locator('#reset-confirm');
    await expect(confirm).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
    await confirm.getByRole('button', { name: 'Keep my plan' }).click();
    await expect(confirm).toBeHidden();
    await expect(startOver).toBeFocused();
  });

  test('course page tables that scroll can be reached with Tab', async ({ page }) => {
    await page.goto('/academics/courses/stramgt-353');
    await ready(page);
    await expect(page.getByRole('group', { name: 'Ratings by term and instructor' })).toHaveAttribute('tabindex', '0');
  });

  test('Add to plan moves focus to its confirmation', async ({ page }) => {
    await page.goto('/academics/courses/stramgt-353');
    await ready(page);
    await page.getByRole('button', { name: 'Add to plan' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Added to' })).toBeFocused();
  });

  test('new listing errors pass axe', async ({ page }) => {
    await page.goto('/marketplace/new');
    await ready(page);
    await page.getByRole('button', { name: 'Create listing' }).click();
    await expect(page.locator('.gso-error').first()).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
  });

  test('planner add-course error passes axe', async ({ page }) => {
    await page.goto('/academics/planner');
    await ready(page);
    const input = page.getByLabel(/Add a course to/).first();
    await input.fill('NOPE 999');
    await input.press('Enter');
    await expect(page.locator('.gso-error').first()).toBeVisible();
    // Playwright's fill() scrolls the field to the very top of the viewport,
    // under the sticky header, where axe reports it as obscured (target-size).
    // Focusing or tabbing in the browser keeps it below the header, so put it
    // where the browser would before scanning.
    await input.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    expect(blocking(await scan(page))).toEqual([]);
  });
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, 'desktop layout only');

  test('sign-in errors pass axe', async ({ page }) => {
    await page.goto('/sign-in');
    await ready(page);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('.gso-alert[role="alert"]')).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
  });

  test('sign-up errors pass axe', async ({ page }) => {
    await page.goto('/sign-up');
    await ready(page);
    await page.getByRole('button', { name: /sign up/i }).click();
    await expect(page.locator('.gso-error, [role="alert"]').first()).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
  });
});

test.describe('leader forms', () => {
  test.use({ storageState: authFile('leader') });
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, 'desktop layout only');

  test('new event errors pass axe', async ({ page }) => {
    await page.goto('/events/new');
    await ready(page);
    await page.getByRole('button', { name: 'Create event' }).click();
    await expect(page.locator('main [role="alert"]').first()).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
  });
});

test.describe('phone keyboard', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 992, 'phone and half-screen layout only');

  test('the phone menu opens from the keyboard, passes axe, and Escape returns focus', async ({ page }) => {
    await page.goto('/academics');
    await ready(page);
    const button = page.locator('.app-menu > summary');
    await button.focus();
    await page.keyboard.press('Enter');
    const panel = page.locator('.app-menu__panel');
    await expect(panel.getByRole('link', { name: 'Events' })).toBeVisible();
    expect(blocking(await scan(page))).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
  });
});
