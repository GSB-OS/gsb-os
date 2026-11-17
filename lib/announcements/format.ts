// Display formats for Announcements and Home, from the Formats table in
// design-system/voice-and-writing.md. Dates and times reuse the Events
// helpers, so "Thu, Nov 12 · 6:00 pm" reads the same on every page.

import { SEP, formatDate, formatDateTime } from '../events/format.js';
import { utcToPacific } from '../events/calendar.js';

export { SEP, formatDate, formatDateTime };

/**
 * When something was posted, such as "just now", "5 min ago", "2 h ago",
 * "yesterday", "3 days ago", and after 7 days the date ("Thu, Nov 12").
 */
export function formatPosted(date: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(date);
}

/** "Jordan L.": first name and last initial, as the writing guide asks for people in lists. */
export function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

/** "Good morning", "Good afternoon" or "Good evening", by the hour in Pacific time. */
export function greeting(now: Date): string {
  const { hour } = utcToPacific(now);
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "1 follower", "12 followers", "No followers yet". */
export function formatFollowers(n: number): string {
  if (n === 0) return 'No followers yet';
  return n === 1 ? '1 follower' : `${n.toLocaleString('en-US')} followers`;
}

/** The first `max` characters of a body on word boundaries, with an ellipsis if it was cut. */
export function excerpt(body: string, max = 280): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}
