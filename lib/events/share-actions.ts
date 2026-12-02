'use server';
// The two buttons on /events/share: "Read invite" fills in the form from a
// calendar invite, and "Share event" saves it. Both need a signed-in student.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { formatDateTime } from './format.js';
import { readUpload } from './read-upload.js';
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

// Without JavaScript the file comes here; Next.js caps a request at 1 MB.
const MAX_INVITE_BYTES = 1_000_000;
const SAVE_FAILED = "We couldn't share the event. Try again in a minute.";

export async function readInviteAction(_prev: ShareFormState, form: FormData): Promise<ShareFormState> {
  if (!(await currentUser())) redirect('/sign-in?next=/events/share');
  const file = form.get('invite');
  if (!(file instanceof File) || file.size === 0) return { token: Date.now(), inviteError: 'Choose the email (.eml) or invite (.ics) first.' };
  if (file.size > MAX_INVITE_BYTES) return { token: Date.now(), inviteError: 'That file is too big to read here. Turn on JavaScript, or fill in the form by hand.' };
  const result = readUpload(file.name, await file.text(), { now: new Date() });
  if ('error' in result) return { token: Date.now(), inviteError: result.error };
  return { token: Date.now(), values: result.values, dates: result.dates, warnings: result.warnings };
}

export async function shareEventAction(prev: ShareFormState, form: FormData): Promise<ShareFormState> {
  const user = await currentUser();
  if (!user) redirect('/sign-in?next=/events/share');
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === 'string' ? v : '';
  };
  const values: ShareValues = Object.fromEntries(
    ['source', 'title', 'category', 'startsAt', 'endsAt', 'signupDeadline', 'location', 'url', 'postedBy', 'description', 'occurrences', 'uid'].map((k) => [k, get(k)]),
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
