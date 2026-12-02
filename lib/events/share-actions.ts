'use server';
// The two buttons on /events/share: "Read invite" fills in the form from a
// calendar invite, and "Share event" saves it. Both need a signed-in student.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { toDateTimeLocal } from './calendar.js';
import { formatDateTime } from './format.js';
import { readInvite } from './ics-import.js';
import { checkShare, saveShare, type ShareField } from './share-event.ts';

export type ShareValues = Partial<Record<ShareField | 'occurrences' | 'uid', string>>;
export type ShareFormState = {
  /** Changes every time an invite is read, so the form fills in again. */
  token?: number;
  values?: ShareValues;
  /** Readable dates when the invite repeats. */
  dates?: string[];
  inviteError?: string;
  warnings?: string[];
  errors?: Partial<Record<ShareField, string>>;
  message?: string;
  skipped?: number;
};

const MAX_INVITE_BYTES = 200_000;
const SAVE_FAILED = "We couldn't share the event. Try again in a minute.";

export async function readInviteAction(_prev: ShareFormState, form: FormData): Promise<ShareFormState> {
  if (!(await currentUser())) redirect('/sign-in?next=/events/share');
  const file = form.get('invite');
  if (!(file instanceof File) || file.size === 0) return { inviteError: 'Choose the invite file (.ics) first.' };
  if (file.size > MAX_INVITE_BYTES) return { inviteError: 'That file is too big to be a calendar invite.' };
  const invite = readInvite(await file.text(), { now: new Date() });
  if (!invite.ok) return { inviteError: invite.error };
  if (invite.cancelled) return { inviteError: 'This invite cancels an event, so there’s nothing to share.' };
  const [one] = invite.occurrences;
  const repeats = invite.occurrences.length > 1;
  return {
    token: Date.now(),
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

export async function shareEventAction(prev: ShareFormState, form: FormData): Promise<ShareFormState> {
  const user = await currentUser();
  if (!user) redirect('/sign-in?next=/events/share');
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === 'string' ? v : '';
  };
  const values: ShareValues = Object.fromEntries(
    ['source', 'title', 'category', 'startsAt', 'endsAt', 'location', 'url', 'postedBy', 'description', 'occurrences', 'uid'].map((k) => [k, get(k)]),
  );
  const checked = checkShare(values, { now: new Date() });
  if (!checked.ok) return { ...prev, token: Date.now(), values, errors: checked.errors };
  let created: number[];
  let skipped: number[];
  try {
    const saved = await saveShare(await getDb(), user, checked.value, { now: new Date() });
    if (!saved.ok) {
      return { ...prev, token: Date.now(), values, message: `You can share up to 20 events a day. Try again after ${formatDateTime(saved.retryAt)}.` };
    }
    ({ created, skipped } = saved);
  } catch (e) {
    console.error('Sharing an event failed:', (e as { code?: string }).code, (e as Error).message);
    return { ...prev, token: Date.now(), values, message: SAVE_FAILED };
  }
  revalidatePath('/events');
  const id = created[0] ?? skipped[0];
  redirect(`/events/${id}?notice=${created.length ? 'shared' : 'already_shared'}`);
}
