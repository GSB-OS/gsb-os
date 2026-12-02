// Turns an uploaded calendar invite (.ics) or email (.eml) into values for
// the Share an event form. Used in the browser (ShareEventForm, so the file
// is never uploaded) and by the server action when JavaScript is off.

import { toDateTimeLocal } from './calendar.js';
import { formatDateTime } from './format.js';
import { readInvite } from './ics-import.js';
import { readEmail } from './eml-import.js';

/**
 * @param {string} name the file's name
 * @param {string} text the file's text
 * @param {{ now: Date }} options
 * @returns {{ error: string } | { values: Record<string, string>, dates?: string[], warnings: string[] }}
 */
export function readUpload(name, text, { now }) {
  const isEmail = /\.eml$/i.test(name) || (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000)) && /^[\w-]+:/m.test(text.slice(0, 500)));
  if (isEmail) {
    const mail = readEmail(text, { now });
    if (!mail.ok) return { error: mail.error };
    const occ = mail.occurrences ?? null;
    const repeats = occ && occ.length > 1;
    return {
      warnings: mail.warnings,
      dates: repeats ? occ.map((o) => formatDateTime(o.startsAt)) : undefined,
      values: {
        source: mail.source,
        title: mail.title,
        postedBy: mail.postedBy,
        url: mail.url,
        description: mail.description,
        location: mail.location ?? '',
        signupDeadline: mail.signupDeadline ?? '',
        startsAt: occ ? toDateTimeLocal(occ[0].startsAt) : (mail.startsAt ?? ''),
        endsAt: occ ? toDateTimeLocal(occ[0].endsAt) : (mail.endsAt ?? ''),
        occurrences: repeats ? JSON.stringify(occ.map((o) => ({ startsAt: o.startsAt.toISOString(), endsAt: o.endsAt.toISOString() }))) : '',
        uid: mail.uid ?? '',
      },
    };
  }
  const invite = readInvite(text, { now });
  if (!invite.ok) return { error: invite.error };
  if (invite.cancelled) return { error: 'This invite cancels an event, so there’s nothing to share.' };
  const [one] = invite.occurrences;
  const repeats = invite.occurrences.length > 1;
  return {
    warnings: invite.warnings,
    dates: repeats ? invite.occurrences.map((o) => formatDateTime(o.startsAt)) : undefined,
    values: {
      source: 'blast',
      title: invite.title,
      description: invite.description,
      location: invite.location,
      url: invite.url,
      postedBy: invite.organizer,
      startsAt: toDateTimeLocal(one.startsAt),
      endsAt: toDateTimeLocal(one.endsAt),
      occurrences: repeats
        ? JSON.stringify(invite.occurrences.map((o) => ({ startsAt: o.startsAt.toISOString(), endsAt: o.endsAt.toISOString() })))
        : '',
      uid: invite.uid ?? '',
    },
  };
}
