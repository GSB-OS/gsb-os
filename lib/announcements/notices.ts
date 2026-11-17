// What a page says after an action redirects back with ?notice=. Copy follows
// design-system/voice-and-writing.md: confirmations in the past tense, errors
// say what to do.

import { REFUSALS } from './rules.js';

export type Notice = { variant: 'success' | 'error'; title: string; body?: string };

const FIXED: Record<string, Notice> = {
  posted: { variant: 'success', title: 'Announcement posted', body: 'Students who follow the group see it first.' },
  saved: { variant: 'success', title: 'Changes saved' },
  deleted: { variant: 'success', title: 'Announcement deleted' },
  followed: { variant: 'success', title: 'Group followed', body: 'Its announcements show under Groups I follow and on your home page.' },
  unfollowed: { variant: 'success', title: 'Group unfollowed' },
  group_missing: { variant: 'error', title: "That group doesn't exist anymore." },
  follow_failed: { variant: 'error', title: "We couldn't update the groups you follow", body: 'Try again in a minute.' },
  delete_failed: { variant: 'error', title: "We couldn't delete the announcement", body: 'Try again in a minute.' },
};

/** The notice for a ?notice= code, or null for an unknown one. */
export function noticeFor(code: unknown): Notice | null {
  if (typeof code !== 'string') return null;
  if (Object.hasOwn(FIXED, code)) return FIXED[code];
  if (Object.hasOwn(REFUSALS, code)) return { variant: 'error', title: REFUSALS[code as keyof typeof REFUSALS] };
  return null;
}
