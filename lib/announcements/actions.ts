'use server';
// Server actions for the Announcements pages. Each one reads the viewer from
// the foundation (never from the form), calls mutations.ts, which checks the
// permissions again, and either redirects with a notice code or returns field
// errors to the form. Database failures become a friendly message, never a
// stack trace.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { createAnnouncement, deleteAnnouncement, followGroup, unfollowGroup, updateAnnouncement } from './mutations.ts';
import { REFUSALS, parseId, type FieldErrors } from './rules.ts';

export type FormState = { message?: string; errors?: FieldErrors; values?: Record<string, string> };

const SAVE_FAILED = "We couldn't save the announcement. Try again in a minute.";

function formInput(formData: FormData) {
  const get = (name: string) => {
    const v = formData.get(name);
    return typeof v === 'string' ? v : undefined;
  };
  return { groupId: get('groupId'), title: get('title'), body: get('body'), pinned: get('pinned') };
}

/** What the student typed, so a failed submit doesn't empty the form. */
function echo(input: ReturnType<typeof formInput>): Record<string, string> {
  return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

function refresh(id?: number) {
  revalidatePath('/');
  revalidatePath('/announcements');
  if (id) revalidatePath(`/announcements/${id}`);
}

/**
 * Where to go back to after Follow or Unfollow. That's the feed URL the form
 * came from, if it's an /announcements URL with plain query values. Anything else
 * goes to /announcements, so the form can't send anyone to another site.
 */
function backTo(raw: FormDataEntryValue | null, notice: string): string {
  const path = typeof raw === 'string' && /^\/announcements(\?[A-Za-z0-9=&_-]{0,200})?$/.test(raw) ? raw : '/announcements';
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.delete('notice');
  params.set('notice', notice);
  return `${base}?${params}#groups`;
}

/** "Follow" in the groups directory. */
export async function followAction(formData: FormData): Promise<void> {
  const groupId = parseId(formData.get('groupId'));
  let notice = 'group_not_found';
  if (groupId !== null) {
    try {
      const result = await followGroup(await getDb(), await currentUser(), groupId, { now: new Date() });
      notice = result.ok ? 'followed' : result.refusal;
    } catch (e) {
      console.error('Following a group failed:', e);
      notice = 'follow_failed';
    }
  }
  refresh();
  redirect(backTo(formData.get('returnTo'), notice));
}

/** "Unfollow" in the groups directory. */
export async function unfollowAction(formData: FormData): Promise<void> {
  const groupId = parseId(formData.get('groupId'));
  let notice = 'group_not_found';
  if (groupId !== null) {
    try {
      const result = await unfollowGroup(await getDb(), await currentUser(), groupId);
      notice = result.ok ? 'unfollowed' : result.refusal;
    } catch (e) {
      console.error('Unfollowing a group failed:', e);
      notice = 'follow_failed';
    }
  }
  refresh();
  redirect(backTo(formData.get('returnTo'), notice));
}

/** The "Post announcement" form (used with useActionState). */
export async function createAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = formInput(formData);
  let id: number;
  try {
    const result = await createAnnouncement(await getDb(), await currentUser(), input, { now: new Date() });
    if (!result.ok) {
      if ('refusal' in result) return { message: REFUSALS[result.refusal], values: echo(input) };
      if ('limit' in result) return { message: result.limit, values: echo(input) };
      return { errors: result.errors, values: echo(input) };
    }
    id = result.id;
  } catch (e) {
    console.error('Posting an announcement failed:', e);
    return { message: SAVE_FAILED, values: echo(input) };
  }
  refresh(id);
  redirect(`/announcements/${id}?notice=posted`);
}

/** The "Edit announcement" form (used with useActionState). */
export async function updateAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = parseId(formData.get('announcementId'));
  if (id === null) return { message: REFUSALS.not_found };
  const input = formInput(formData);
  try {
    const result = await updateAnnouncement(await getDb(), await currentUser(), id, input, { now: new Date() });
    if (!result.ok) {
      if ('refusal' in result) return { message: REFUSALS[result.refusal], values: echo(input) };
      if ('limit' in result) return { message: result.limit, values: echo(input) };
      return { errors: result.errors, values: echo(input) };
    }
  } catch (e) {
    console.error('Saving an announcement failed:', e);
    return { message: SAVE_FAILED, values: echo(input) };
  }
  refresh(id);
  redirect(`/announcements/${id}?notice=saved`);
}

/** "Delete announcement" (author) or "Remove announcement" (admin), after confirming on the page. */
export async function deleteAnnouncementAction(formData: FormData): Promise<void> {
  const id = parseId(formData.get('announcementId'));
  if (id === null) redirect('/announcements');
  let notice: string;
  try {
    const result = await deleteAnnouncement(await getDb(), await currentUser(), id);
    notice = result.ok ? (result.byAuthor ? 'deleted' : 'removed') : result.refusal;
  } catch (e) {
    console.error('Deleting an announcement failed:', e);
    notice = 'delete_failed';
  }
  refresh(id);
  // A deleted announcement has no page left, so go back to the feed.
  redirect(notice === 'deleted' || notice === 'removed' ? `/announcements?notice=${notice}` : `/announcements/${id}?notice=${notice}`);
}
