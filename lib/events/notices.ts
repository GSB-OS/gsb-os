// What the event page says after an action redirects back with ?notice=.
// Copy follows design-system/voice-and-writing.md: confirmations in the past
// tense, waiting messages factual and reassuring, errors say what to do.

import { REFUSALS, type Refusal } from './mutations.ts';
import { formatTime } from './format.js';

export type Notice = { variant: 'success' | 'info' | 'error'; title: string; body?: string };

const FIXED: Record<string, Notice> = {
  going: { variant: 'success', title: "You're going", body: "It's on your My events page." },
  left: { variant: 'success', title: "You're no longer signed up" },
  created: { variant: 'success', title: 'Event created', body: 'Students can sign up now.' },
  saved: { variant: 'success', title: 'Changes saved' },
  cancelled_by_you: {
    variant: 'success',
    title: 'Event cancelled',
    body: 'Everyone who signed up now sees it as cancelled.',
  },
  signup_failed: { variant: 'error', title: "We couldn't sign you up", body: 'Try again in a minute.' },
  leave_failed: { variant: 'error', title: "We couldn't update your sign-up", body: 'Try again in a minute.' },
  cancel_failed: { variant: 'error', title: "We couldn't cancel the event", body: 'Try again in a minute.' },
  remove_failed: { variant: 'error', title: "We couldn't remove the event", body: 'Try again in a minute.' },
  removed: { variant: 'success', title: 'Event removed', body: 'It no longer shows in Events, and its sign-ups are deleted.' },
  shared: { variant: 'success', title: 'Event shared', body: 'Classmates can see it on Events now. Thanks for adding it.' },
  already_shared: { variant: 'info', title: 'Someone already shared this event', body: 'Here it is. Nothing was added.' },
  save_limit: { variant: 'error', title: 'You have 300 saved events', body: 'Unsave a few on My events to save more.' },
};

/**
 * When the sign-up and leave limit frees up, from ?until= (milliseconds since
 * the epoch, set by actions.ts). Null if missing or not a plausible time.
 */
function parseUntil(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) return null;
  const at = new Date(Number(value));
  return Number.isNaN(at.getTime()) ? null : at;
}

/** The notice for a ?notice= code, or null for an unknown one. */
export function noticeFor(
  code: unknown,
  { waitlistPosition, until }: { waitlistPosition: number | null; until?: unknown },
): Notice | null {
  if (typeof code !== 'string') return null;
  if (code === 'action_limit') {
    // "You've signed up or left events 30 times in the last hour. Try again after 6:00 pm."
    const retryAt = parseUntil(until);
    return {
      variant: 'error',
      title: `${REFUSALS.action_limit} ${retryAt ? `Try again after ${formatTime(retryAt)}.` : 'Try again in an hour.'}`,
    };
  }
  if (code === 'waitlist') {
    return {
      variant: 'info',
      title: "You're on the waitlist",
      body: waitlistPosition
        ? `You're #${waitlistPosition} on the waitlist. If a spot opens, you're in automatically.`
        : "If a spot opens, you're in automatically.",
    };
  }
  if (Object.hasOwn(FIXED, code)) return FIXED[code];
  if (Object.hasOwn(REFUSALS, code)) return { variant: 'error', title: REFUSALS[code as Refusal] };
  return null;
}
