// What the ride page says after an action redirects back with ?notice=.
// Copy follows design-system/voice-and-writing.md: confirmations in the past
// tense, then the consequence; errors say what to do. Same shape as
// lib/events/notices.ts.

import { DONE } from './trips.js';
import { REFUSALS, type Refusal } from './store.ts';

export type Notice = { variant: 'success' | 'info' | 'error'; title: string; body?: string };

const FIXED: Record<string, Notice> = {
  posted: { variant: 'success', title: 'Ride posted', body: "It's on your My rides page. Classmates can join now." },
  joined: { variant: 'success', title: "You're in", body: 'Riders in this ride can now see your name and Stanford email.' },
  left: { variant: 'success', title: DONE.left },
  closed: { variant: 'success', title: 'Ride closed', body: 'Riders can no longer join. Everyone already in keeps their seat.' },
  flight_saved: { variant: 'success', title: 'Flight saved', body: 'Only you and the person who posted this ride can see it.' },
  flight_removed: { variant: 'success', title: 'Flight removed' },
  join_limit: { variant: 'error', title: "You've joined a lot of rides today", body: 'You can join up to 10 rides in 24 hours. Try again tomorrow.' },
  join_failed: { variant: 'error', title: "We couldn't add you to this ride", body: 'Try again in a minute.' },
  leave_failed: { variant: 'error', title: "We couldn't take you off this ride", body: 'Try again in a minute.' },
  close_failed: { variant: 'error', title: "We couldn't close this ride", body: 'Try again in a minute.' },
};

/** The notice for a ?notice= code, or null for an unknown one. */
export function noticeFor(code: unknown): Notice | null {
  if (typeof code !== 'string') return null;
  if (Object.hasOwn(FIXED, code)) return FIXED[code];
  if (Object.hasOwn(REFUSALS, code)) return { variant: 'error', title: REFUSALS[code as Refusal] };
  return null;
}
