// Course reviews and bidding tips, end to end: a student posts, updates and
// deletes a review and a tip, an admin can remove a student's review, and the
// section passes axe (WCAG 2.2 AA) with its errors, notices and confirmations
// showing. Each project uses its own course, and the review and tip tests use
// different courses, so parallel runs never clean up each other's posts.

import { expect, test, type Page } from '@playwright/test';
import { authFile, blocking, ready, scan } from './helpers.ts';

const REVIEW_COURSE: Record<string, string> = { desktop: 'stramgt-202', dark: 'stramgt-206', phone: 'stramgt-210' };
const TIP_COURSE: Record<string, string> = { desktop: 'mktg-240', dark: 'mktg-248', phone: 'mktg-249' };
const reviewSlugFor = (project: string) => REVIEW_COURSE[project] ?? 'stramgt-221';
const tipSlugFor = (project: string) => TIP_COURSE[project] ?? 'mktg-321';

async function noBlockingFindings(page: Page) {
  // After a form posts, the page can be scanned before Next.js sets its title,
  // which axe reports as "document-title". Wait for the title first.
  await expect(page).toHaveTitle(/\S/);
  expect(blocking(await scan(page))).toEqual([]);
}

/** Deletes the student's own review and tips on this course, left by an earlier run. */
async function startClean(page: Page, url: string) {
  await page.goto(`${url}?delete=review#reviews`);
  await ready(page);
  const leftover = page.getByRole('button', { name: 'Delete review' });
  if (await leftover.count()) {
    await leftover.click();
    await expect(page.getByText('Review deleted.')).toBeVisible();
  }
  for (let i = 0; i < 5; i++) {
    const tip = page.getByRole('link', { name: 'Delete tip' }).first();
    if (!(await tip.count())) break;
    await tip.click();
    await page.getByRole('button', { name: 'Delete tip' }).click();
    await expect(page.getByText('Tip deleted.')).toBeVisible();
  }
}

test.describe('course reviews and bidding tips', () => {
  test.use({ storageState: authFile('student') });

  test('a student posts, updates and deletes a review', async ({ page, browser }, info) => {
    const url = `/academics/courses/${reviewSlugFor(info.project.name)}`;
    await startClean(page, url);
    await page.goto(`${url}#reviews`);
    await ready(page);

    // Nothing filled in: both required fields say how to fix them.
    await page.getByRole('button', { name: 'Post review' }).click();
    await expect(page.getByText('Pick a rating from 1 to 5 stars.')).toBeVisible();
    await expect(page.getByText('Write a few words first.')).toBeVisible();
    await expect(page.getByLabel('Your review')).toHaveAttribute('aria-invalid', 'true');
    await noBlockingFindings(page);

    await page.locator('label[for="review-rating-4"]').click();
    await page.getByLabel('Your review').fill('Light reading, great discussions, and a final project you can make your own.');
    await page.getByRole('button', { name: 'Post review' }).click();
    await expect(page.getByText('Review posted.')).toBeVisible();
    const list = page.getByRole('list', { name: /^Reviews of / });
    await expect(list.getByText('great discussions')).toBeVisible();
    await expect(list.getByText(/^MBA student · /)).toBeVisible();
    await expect(page.getByRole('img', { name: /^Rated 4\.0 out of 5 from 1 review$/ })).toBeVisible();
    await noBlockingFindings(page);

    // An admin sees it without the author's name, and can remove it.
    const adminContext = await browser.newContext({ storageState: authFile('admin') });
    const admin = await adminContext.newPage();
    await admin.goto(`${url}#reviews`);
    await expect(admin.getByRole('link', { name: 'Remove review' })).toBeVisible();
    await expect(admin.getByText('Sam Rivera')).toHaveCount(0);
    await adminContext.close();

    // Saving again updates the same review.
    await page.locator('label[for="review-rating-5"]').click();
    await page.getByRole('button', { name: 'Update review' }).click();
    await expect(page.getByText('Review updated.')).toBeVisible();
    await expect(page.getByRole('img', { name: /^Rated 5\.0 out of 5 from 1 review$/ })).toBeVisible();

    await page.getByRole('link', { name: 'Delete review' }).click();
    await expect(page.getByText(/^Delete your review of /)).toBeVisible();
    await noBlockingFindings(page);
    await page.getByRole('button', { name: 'Delete review' }).click();
    await expect(page.getByText('Review deleted.')).toBeVisible();
    await expect(page.getByText('No reviews yet')).toBeVisible();
  });

  test('a student adds and deletes a bidding tip', async ({ page }, info) => {
    const url = `/academics/courses/${tipSlugFor(info.project.name)}`;
    await startClean(page, url);
    await page.goto(`${url}#tips`);
    await ready(page);

    await page.getByLabel('Your tip').fill('Bid 900 points to be safe.');
    await page.getByRole('button', { name: 'Add tip' }).click();
    await expect(page.locator('#tip-body-error')).toHaveText(/Don’t post bid points or results\./);
    await expect(page.getByLabel('Your tip')).toHaveValue('Bid 900 points to be safe.');
    await noBlockingFindings(page);

    await page.getByLabel('Your tip').fill('Clears in round 1 most years, so MBA1s can get in.');
    await page.getByRole('button', { name: 'Add tip' }).click();
    await expect(page.getByText('Tip added.')).toBeVisible();
    const tips = page.getByRole('list', { name: /^Bidding tips for / });
    await expect(tips.getByText('Clears in round 1 most years')).toBeVisible();
    await expect(tips.getByText(/^Your tip · /)).toBeVisible();
    await expect(page.getByLabel('Your tip')).toHaveValue('');

    await page.getByRole('link', { name: 'Delete tip' }).click();
    await page.getByRole('button', { name: 'Delete tip' }).click();
    await expect(page.getByText('Tip deleted.')).toBeVisible();
    await expect(page.getByText('No tips yet')).toBeVisible();
  });
});
