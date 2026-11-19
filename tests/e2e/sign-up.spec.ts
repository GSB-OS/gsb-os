// Sign-up with email verification (#42, #50), end to end: signing up starts
// no session, the account can't sign in until the emailed link is opened
// with the password, the link works once, and signing up again with a taken
// address looks exactly the same as a new one. The dev server saves each
// email in tests/e2e/.outbox (MAIL_DEV_OUTBOX), which is how the test reads
// the link. Each page passes axe.

import { expect, test, type Page } from '@playwright/test';
import { blocking, ready, scan } from './helpers.ts';
import { mailsTo, type OutboxMail } from './outbox.ts';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, 'desktop layout only');

const STRONG = 'quartz-lantern-figure-ochre-71';

async function signUp(page: Page, email: string, password = STRONG) {
  await page.goto('/sign-up');
  await ready(page);
  await page.getByLabel('Name').fill('Casey Park');
  await page.getByLabel('Stanford email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByText('Check your Stanford email')).toBeVisible();
  await expect(page.getByText(`We sent a message to ${email}.`)).toBeVisible();
}

async function nextMail(email: string, count: number): Promise<OutboxMail> {
  await expect.poll(() => mailsTo(email).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(count);
  return mailsTo(email)[count - 1];
}

async function signInFails(page: Page, email: string) {
  await page.goto('/sign-in');
  await ready(page);
  await page.getByLabel('Stanford email').fill(email);
  await page.getByLabel('Password').fill(STRONG);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // The local database keeps attempt counts between runs, and next dev sends
  // x-forwarded-for, so the per-IP limit may answer first. Either way the
  // account must not get in.
  await expect(page.locator('.gso-alert[role="alert"]')).toContainText(/don't match|Too many attempts/);
  await expect(page).toHaveURL(/\/sign-in/);
}

test('sign up, open the emailed link, enter the password, and land signed in', async ({ page }, info) => {
  const email = `e2e.${info.project.name}.${Date.now()}@stanford.edu`;
  await signUp(page, email);
  expect(blocking(await scan(page))).toEqual([]);
  const mail = await nextMail(email, 1);
  expect(mail.kind).toBe('verify');

  // No session yet, and sign-in refuses until the link is used.
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in/);
  await signInFails(page, email);

  await page.goto(mail.link);
  await ready(page);
  await expect(page.getByRole('heading', { name: 'Finish signing up' })).toBeVisible();
  expect(blocking(await scan(page))).toEqual([]);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Finish signing up' }).click();
  await expect(page.getByText("That's not the password you chose when you signed up. Try again.")).toBeVisible();
  await page.getByLabel('Password').fill(STRONG);
  await page.getByRole('button', { name: 'Finish signing up' }).click();
  await expect(page).not.toHaveURL(/verify-email|sign-in/);

  // The link works once: signed out, it now says so and offers a new one.
  await page.context().clearCookies();
  await page.goto(mail.link);
  await ready(page);
  await expect(page.getByText('This link has already been used')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send the link again' })).toBeVisible();
  expect(blocking(await scan(page))).toEqual([]);

  // Signing up again with the same address looks the same, and the email is
  // a sign-in note instead of a link.
  await signUp(page, email, 'velvet-harbor-compass-thistle-38');
  const note = await nextMail(email, 2);
  expect(note.kind).toBe('already-registered');
  expect(new URL(note.link).pathname).toBe('/sign-in');
});

test('an unknown link shows a friendly page that can send a new link', async ({ page }, info) => {
  await page.goto('/verify-email?token=not-a-real-token');
  await ready(page);
  await expect(page.getByText("This link doesn't work")).toBeVisible();
  const email = `e2e.resend.${info.project.name}.${Date.now()}@stanford.edu`;
  await page.getByLabel('Stanford email').fill(email);
  await page.getByRole('button', { name: 'Send the link again' }).click();
  // Same answer for an address with no sign-up, and nothing is sent.
  await expect(page.getByText(`If ${email} has a GSB OS sign-up, we sent it a new message.`)).toBeVisible();
  expect(blocking(await scan(page))).toEqual([]);
  expect(mailsTo(email)).toEqual([]);
});
