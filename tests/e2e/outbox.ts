// The dev server's saved sign-up emails (MAIL_DEV_OUTBOX, set in
// playwright.config.ts). Gitignored. Its own file, without Playwright
// imports, so the config can load it.

import fs from 'node:fs';
import path from 'node:path';

export const OUTBOX_DIR = path.join(import.meta.dirname, '.outbox');

export type OutboxMail = { kind: 'verify' | 'already-registered'; to: string; subject: string; text: string; link: string };

/** Every saved email to `to`, oldest first. */
export function mailsTo(to: string): OutboxMail[] {
  if (!fs.existsSync(OUTBOX_DIR)) return [];
  return fs
    .readdirSync(OUTBOX_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX_DIR, f), 'utf8')) as OutboxMail)
    .filter((m) => m.to === to);
}
