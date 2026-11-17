'use server';
// Server actions for the Events pages. Each one reads the viewer from the
// foundation adapter (never from the form), calls lib/events/mutations.ts,
// and either redirects with a notice code or returns field errors to the form.
// Database failures become a friendly message, never a stack trace.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { formatDateTime } from './format.js';
import { addGroupLeader, removeGroupLeader } from './group-leaders.ts';
import {
  cancelEvent,
  createEvent,
  leave,
  parseEventId,
  REFUSALS,
  removeEvent,
  signUp,
  updateEvent,
  type EventFormInput,
  type FieldErrors,
} from './mutations.ts';

export type FormState = { message?: string; errors?: FieldErrors; values?: Record<string, string> };

const SAVE_FAILED = "We couldn't save the event. Try again in a minute.";

/** The refusal, plus when to try again if a limit was reached. */
function refusalMessage(result: { refusal: keyof typeof REFUSALS; retryAt?: Date }): string {
  const text = REFUSALS[result.refusal];
  return result.retryAt ? `${text} Try again after ${formatDateTime(result.retryAt)}.` : text;
}

function formInput(formData: FormData): EventFormInput {
  const get = (name: string) => {
    const v = formData.get(name);
    return typeof v === 'string' ? v : undefined;
  };
  return {
    title: get('title'),
    description: get('description'),
    category: get('category'),
    location: get('location'),
    startsAt: get('startsAt'),
    endsAt: get('endsAt'),
    capacity: get('capacity'),
    groupId: get('groupId'),
  };
}

/** What the student typed, so a failed submit doesn't empty the form. */
function echo(input: EventFormInput): Record<string, string> {
  return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

function refresh(eventId?: number) {
  revalidatePath('/events');
  if (eventId) revalidatePath(`/events/${eventId}`);
}

/** `?notice=…`, plus `&until=<ms>` when the sign-up and leave limit was reached. */
function noticeQuery(notice: string, retryAt?: Date): string {
  return retryAt ? `notice=${notice}&until=${retryAt.getTime()}` : `notice=${notice}`;
}

/** "Sign up" or "Join waitlist". Redirects back to the event with a notice. */
export async function signUpAction(formData: FormData): Promise<void> {
  const eventId = parseEventId(formData.get('eventId'));
  if (eventId === null) redirect('/events');
  let query: string;
  try {
    const result = await signUp(await getDb(), await currentUser(), eventId, { now: new Date() });
    query = result.ok ? noticeQuery(result.status) : noticeQuery(result.reason, 'retryAt' in result ? result.retryAt : undefined);
  } catch (e) {
    console.error('Sign-up failed:', e);
    query = noticeQuery('signup_failed');
  }
  refresh(eventId);
  redirect(`/events/${eventId}?${query}`);
}

/** "Leave event" or "Leave waitlist", after confirming on the page. */
export async function leaveAction(formData: FormData): Promise<void> {
  const eventId = parseEventId(formData.get('eventId'));
  if (eventId === null) redirect('/events');
  let query: string;
  try {
    const result = await leave(await getDb(), await currentUser(), eventId, { now: new Date() });
    query = result.ok ? noticeQuery('left') : noticeQuery(result.reason, 'retryAt' in result ? result.retryAt : undefined);
  } catch (e) {
    console.error('Leaving an event failed:', e);
    query = noticeQuery('leave_failed');
  }
  refresh(eventId);
  redirect(`/events/${eventId}?${query}`);
}

/** The "Create event" form (used with useActionState). */
export async function createEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = formInput(formData);
  let id: number;
  try {
    const result = await createEvent(await getDb(), await currentUser(), input, { now: new Date() });
    if (!result.ok) {
      return 'refusal' in result
        ? { message: refusalMessage(result), values: echo(input) }
        : { errors: result.errors, values: echo(input) };
    }
    id = result.id;
  } catch (e) {
    console.error('Creating an event failed:', e);
    return { message: SAVE_FAILED, values: echo(input) };
  }
  refresh(id);
  redirect(`/events/${id}?notice=created`);
}

/** The "Edit event" form (used with useActionState). */
export async function updateEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const eventId = parseEventId(formData.get('eventId'));
  if (eventId === null) return { message: REFUSALS.not_found };
  const input = formInput(formData);
  try {
    const result = await updateEvent(await getDb(), await currentUser(), eventId, input, { now: new Date() });
    if (!result.ok) {
      return 'refusal' in result
        ? { message: refusalMessage(result), values: echo(input) }
        : { errors: result.errors, values: echo(input) };
    }
  } catch (e) {
    console.error('Saving an event failed:', e);
    return { message: SAVE_FAILED, values: echo(input) };
  }
  refresh(eventId);
  redirect(`/events/${eventId}?notice=saved`);
}

/** "Cancel event", after confirming on the edit page. */
export async function cancelEventAction(formData: FormData): Promise<void> {
  const eventId = parseEventId(formData.get('eventId'));
  if (eventId === null) redirect('/events');
  let notice: string;
  try {
    const result = await cancelEvent(await getDb(), await currentUser(), eventId, { now: new Date() });
    notice = result.ok ? 'cancelled_by_you' : result.refusal;
  } catch (e) {
    console.error('Cancelling an event failed:', e);
    notice = 'cancel_failed';
  }
  refresh(eventId);
  redirect(`/events/${eventId}?notice=${notice}`);
}

/** "Remove event" (admins), after confirming on the event page. */
export async function removeEventAction(formData: FormData): Promise<void> {
  const eventId = parseEventId(formData.get('eventId'));
  if (eventId === null) redirect('/events');
  let notice: string;
  try {
    const result = await removeEvent(await getDb(), await currentUser(), eventId);
    notice = result.ok ? 'removed' : result.refusal;
  } catch (e) {
    console.error('Removing an event failed:', e);
    notice = 'remove_failed';
  }
  refresh(eventId);
  // A removed event has no page left, so go back to the list.
  redirect(notice === 'removed' ? '/events?notice=removed' : `/events/${eventId}?notice=${notice}`);
}

/** The group and user ids from the group leaders forms. */
function leaderForm(formData: FormData): { groupId: number; userId: number } | null {
  const groupId = parseEventId(formData.get('groupId'));
  const userId = parseEventId(formData.get('userId'));
  return groupId !== null && userId !== null ? { groupId, userId } : null;
}

/** "Add leader" on /events/group-leaders (admins). */
export async function addGroupLeaderAction(formData: FormData): Promise<void> {
  const ids = leaderForm(formData);
  let notice: string;
  if (!ids) {
    notice = 'choose_both';
  } else {
    try {
      const result = await addGroupLeader(await getDb(), await currentUser(), ids);
      notice = result.ok ? 'added' : result.refusal;
    } catch (e) {
      console.error('Adding a group leader failed:', e instanceof Error ? e.message : e);
      notice = 'failed';
    }
  }
  revalidatePath('/events/group-leaders');
  redirect(`/events/group-leaders?notice=${notice}`);
}

/** "Remove leader" on /events/group-leaders (admins). */
export async function removeGroupLeaderAction(formData: FormData): Promise<void> {
  const ids = leaderForm(formData);
  let notice = 'failed';
  if (ids) {
    try {
      const result = await removeGroupLeader(await getDb(), await currentUser(), ids);
      notice = result.ok ? 'removed' : result.refusal;
    } catch (e) {
      console.error('Removing a group leader failed:', e instanceof Error ? e.message : e);
    }
  }
  revalidatePath('/events/group-leaders');
  redirect(`/events/group-leaders?notice=${notice}`);
}
