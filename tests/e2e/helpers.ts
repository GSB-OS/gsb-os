// Shared helpers for the end-to-end accessibility specs.

import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export type Role = 'student' | 'leader' | 'admin';

export const ROLES: readonly Role[] = ['student', 'leader', 'admin'];

export const EMAILS: Record<Role, string> = {
  student: 'test.student@stanford.edu',
  leader: 'test.leader@stanford.edu',
  admin: 'test.admin@stanford.edu',
};

/** Signed-in browser state per role, written by auth.setup.ts (gitignored). */
export const AUTH_DIR = path.join(import.meta.dirname, '.auth');
export const authFile = (role: Role) => path.join(AUTH_DIR, `${role}.json`);

/** Ids the setup step found or created: an event and the student's own listing. */
export type Ids = { eventId: string; listingId: string; sampleListingId: string };
export const IDS_FILE = path.join(AUTH_DIR, 'ids.json');
export const readIds = (): Ids => JSON.parse(fs.readFileSync(IDS_FILE, 'utf8'));

/** The seed users' password, from .env.local. Never logged. */
export function seedPassword(): string {
  const password = process.env.SEED_USER_PASSWORD;
  if (!password) throw new Error('Set SEED_USER_PASSWORD in .env.local (see .env.example) before running npm run test:e2e.');
  return password;
}

/** WCAG 2.0, 2.1 and 2.2 at levels A and AA. */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export type Finding = { id: string; impact: string | null | undefined; help: string; nodes: number; targets: string[] };

const toFinding = (v: { id: string; impact?: string | null; help: string; nodes: { target: unknown[] }[] }): Finding => ({
  id: v.id,
  impact: v.impact,
  help: v.help,
  nodes: v.nodes.length,
  targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
});

/**
 * Runs axe once on the page. `wcag` holds the WCAG A and AA violations, which
 * the specs fail on when they're serious or critical. `bestPractice` holds
 * axe's other rules (heading order, landmarks and the like), which the specs
 * only record. The Next.js dev overlay is left out because it isn't part of
 * the app and doesn't ship.
 */
export async function scanAll(page: Page): Promise<{ wcag: Finding[]; bestPractice: Finding[] }> {
  const results = await new AxeBuilder({ page })
    .withTags([...WCAG_TAGS, 'best-practice'])
    .exclude('nextjs-portal')
    .analyze();
  const isWcag = (tags: string[]) => tags.some((t) => WCAG_TAGS.includes(t));
  return {
    wcag: results.violations.filter((v) => isWcag(v.tags)).map(toFinding),
    bestPractice: results.violations.filter((v) => !isWcag(v.tags)).map(toFinding),
  };
}

/** The WCAG A and AA violations on the page. */
export async function scan(page: Page): Promise<Finding[]> {
  return (await scanAll(page)).wcag;
}

export const blocking = (findings: Finding[]) => findings.filter((f) => f.impact === 'serious' || f.impact === 'critical');

/** True when the page is wider than the window, so it scrolls sideways. */
export async function scrollsSideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Waits for the page's heading and for client components to hydrate. */
export async function ready(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}
