'use server';
// Server actions for the Announcements pages. Each reads the viewer from the
// foundation (never from the form), calls mutations.ts, and redirects with a
// notice code or returns field errors. Database failures become a friendly
// message, never a stack trace.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { createAnnouncement, deleteAnnouncement, setFollowing, updateAnnouncement, type FieldErrors } from './mutations.ts';
import { REFUSALS, parseId } from './rules.js';
import { formatDateTime } from '../events/format.js';

export type FormState = { message?: string; errors?: FieldErrors; values?: Record<string, string> };

const SAVE_FAILED = "We couldn't save the announcement. Try again in a minute.";

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v : '';
};
const values = (form: FormData) => ({ groupId: field(form, 'groupId'), title: field(form, 'title'), body: field(form, 'body') });

function refresh() {
  revalidatePath('/announcements', 'layout');
  revalidatePath('/');
}

/** A safe place to go back to after following: only our own pages. */
function backTo(form: FormData, fallback: string): string {
  const v = field(form, 'back');
  return v.startsWith('/announcements') && !v.startsWith('//') ? v : fallback;
}

export async function createAnnouncementAction(_prev: FormState, form: FormData): Promise<FormState> {
  const input = values(form);
  let id: number;
  try {
    const result = await createAnnouncement(await getDb(), await currentUser(), input);
    if (!result.ok) {
      if ('errors' in result) return { errors: result.errors, values: input };
      const text = REFUSALS[result.refusal];
      return { message: result.retryAt ? `${text} Try again after ${formatDateTime(result.retryAt)}.` : text, values: input };
    }
    id = result.id;
  } catch (e) {
    console.error('Posting an announcement failed:', (e as { code?: string }).code, (e as Error).message);
    return { message: SAVE_FAILED, values: input };
  }
  refresh();
  redirect(`/announcements?notice=posted#announcement-${id}`);
}

export async function updateAnnouncementAction(_prev: FormState, form: FormData): Promise<FormState> {
  const id = parseId(field(form, 'id'));
  if (id === null) redirect('/announcements');
  const input = values(form);
  try {
    const result = await updateAnnouncement(await getDb(), await currentUser(), id, input);
    if (!result.ok) {
      if ('errors' in result) return { errors: result.errors, values: input };
      return { message: REFUSALS[result.refusal], values: input };
    }
  } catch (e) {
    console.error('Saving an announcement failed:', (e as { code?: string }).code, (e as Error).message);
    return { message: SAVE_FAILED, values: input };
  }
  refresh();
  redirect(`/announcements?notice=saved#announcement-${id}`);
}

export async function deleteAnnouncementAction(form: FormData): Promise<void> {
  const id = parseId(field(form, 'id'));
  if (id === null) redirect('/announcements');
  let notice = 'deleted';
  try {
    const result = await deleteAnnouncement(await getDb(), await currentUser(), id);
    if (!result.ok) notice = result.refusal;
  } catch (e) {
    console.error('Deleting an announcement failed:', (e as { code?: string }).code, (e as Error).message);
    notice = 'delete_failed';
  }
  refresh();
  redirect(notice === 'deleted' ? '/announcements?notice=deleted' : `/announcements/${id}/edit?notice=${notice}`);
}

/** Follow or Unfollow, from the group directory or a group page. */
export async function followAction(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect('/sign-in?next=/announcements/groups');
  const groupId = parseId(field(form, 'groupId'));
  const back = backTo(form, '/announcements/groups');
  if (groupId === null) redirect(back);
  const follow = field(form, 'follow') === '1';
  let notice = follow ? 'followed' : 'unfollowed';
  try {
    if (!(await setFollowing(await getDb(), user, groupId, follow))) notice = 'group_missing';
  } catch (e) {
    console.error('Following a group failed:', (e as { code?: string }).code, (e as Error).message);
    notice = 'follow_failed';
  }
  refresh();
  const url = new URL(back, 'http://x');
  url.searchParams.set('notice', notice);
  redirect(`${url.pathname}${url.search}`);
}
