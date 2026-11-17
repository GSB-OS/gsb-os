// What the Announcements pages say after an action redirects back with
// ?notice=. Copy follows design-system/voice-and-writing.md. Confirmations are
// in the past tense, and errors say what to do.

import { REFUSALS, type Refusal } from './rules.ts';

export type Notice = { variant: 'success' | 'info' | 'error'; title: string; body?: string };

const FIXED: Record<string, Notice> = {
  posted: { variant: 'success', title: 'Announcement posted', body: "It's in the feed of everyone who follows the group." },
  saved: { variant: 'success', title: 'Changes saved' },
  deleted: { variant: 'success', title: 'Announcement deleted', body: 'It no longer shows for anyone.' },
  removed: { variant: 'success', title: 'Announcement removed', body: 'It no longer shows for anyone.' },
  followed: { variant: 'success', title: 'Group followed', body: 'Its announcements now show in your feed.' },
  unfollowed: { variant: 'success', title: 'Group unfollowed', body: 'Its announcements no longer show in your feed.' },
  follow_failed: { variant: 'error', title: "We couldn't update the groups you follow", body: 'Try again in a minute.' },
  delete_failed: { variant: 'error', title: "We couldn't delete the announcement", body: 'Try again in a minute.' },
};

/** The notice for a ?notice= code, or null for an unknown one. */
export function noticeFor(code: unknown): Notice | null {
  if (typeof code !== 'string') return null;
  if (Object.hasOwn(FIXED, code)) return FIXED[code];
  if (Object.hasOwn(REFUSALS, code)) return { variant: 'error', title: REFUSALS[code as Refusal] };
  return null;
}
