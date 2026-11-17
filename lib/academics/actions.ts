'use server';
// Server actions for course reviews and bidding tips. Every check runs here;
// the forms' own limits only answer faster. Each action finds the course
// again from its slug, so a form can't post to a course that isn't listed.

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireUser } from '../auth/index.ts';
import { getDb } from '../db/db.ts';
import { addTip, courseRef, deleteReview, deleteTip, saveReview, type DeleteResult } from './reviews.ts';
import { TIP_LIMITS, validateReview, validateTip, type ReviewField } from './validation.ts';

export type ReviewFormValues = { rating: string; body: string; termTaken: string; professorId: string };
export type ReviewFormState = { errors: Partial<Record<ReviewField | 'form', string>>; values: ReviewFormValues } | null;
export type TipFormState = { errors: { body?: string; form?: string }; values: { body: string } } | null;

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');
const slugOf = (form: FormData) => {
  const slug = text(form.get('slug'));
  return /^[a-z0-9-]+$/.test(slug) ? slug : null;
};
const idOf = (form: FormData) => {
  const id = text(form.get('id'));
  return /^\d+$/.test(id) ? Number(id) : null;
};
const coursePath = (slug: string) => `/academics/courses/${slug}`;

/** Logs the error code and message only, never the values a student typed. */
function logError(context: string, e: unknown): void {
  const err = e as { code?: unknown; message?: unknown } | null;
  const code = typeof err?.code === 'string' ? ` [${err.code}]` : '';
  console.error(`${context}${code}: ${typeof err?.message === 'string' ? err.message : 'unknown error'}`);
}

const NO_COURSE = "We couldn't find this course. Go back to the catalog and open it again.";

/** Posts or updates the student's review from the course page. */
export async function saveReviewAction(_prev: ReviewFormState, form: FormData): Promise<ReviewFormState> {
  const slug = slugOf(form);
  const user = await requireUser(slug ? coursePath(slug) : '/academics');
  const values: ReviewFormValues = {
    rating: text(form.get('rating')),
    body: text(form.get('body')),
    termTaken: text(form.get('termTaken')),
    professorId: text(form.get('professorId')),
  };
  let created: boolean;
  try {
    const db = await getDb();
    const course = slug ? await courseRef(db, slug) : null;
    if (!course) return { errors: { form: NO_COURSE }, values };
    const checked = validateReview(values, { professorIds: course.professors.map((p) => p.id) });
    if (!checked.ok) return { errors: checked.errors, values };
    ({ created } = await saveReview(db, { courseId: course.id, userId: user.id, fields: checked.value }));
  } catch (e) {
    logError('Saving a course review failed', e);
    return { errors: { form: "We couldn't save your review. Try again in a minute." }, values };
  }
  revalidatePath(coursePath(slug!));
  redirect(`${coursePath(slug!)}?done=${created ? 'review-posted' : 'review-updated'}#reviews`);
}

/** Deletes a review: the author's own, or any review for an admin. */
export async function deleteReviewAction(form: FormData): Promise<void> {
  const slug = slugOf(form) ?? '';
  const user = await requireUser(slug ? coursePath(slug) : '/academics');
  const id = idOf(form);
  let result: DeleteResult | 'failed' = 'not-found';
  if (id !== null) {
    try {
      result = await deleteReview(await getDb(), id, user);
    } catch (e) {
      logError('Deleting a course review failed', e);
      result = 'failed';
    }
  }
  if (!slug) redirect('/academics');
  revalidatePath(coursePath(slug));
  const done = { deleted: 'review-deleted', removed: 'review-removed', 'not-found': 'review-gone', 'not-allowed': 'not-allowed', failed: 'failed' }[result];
  redirect(`${coursePath(slug)}?done=${done}#reviews`);
}

/** Adds a bidding tip from the course page. */
export async function addTipAction(_prev: TipFormState, form: FormData): Promise<TipFormState> {
  const slug = slugOf(form);
  const user = await requireUser(slug ? coursePath(slug) : '/academics');
  const values = { body: text(form.get('body')) };
  try {
    const db = await getDb();
    const course = slug ? await courseRef(db, slug) : null;
    if (!course) return { errors: { form: NO_COURSE }, values };
    const checked = validateTip(values);
    if (!checked.ok) return { errors: checked.errors, values };
    const result = await addTip(db, { courseId: course.id, userId: user.id, body: checked.value.body });
    if (!result.ok) {
      const message =
        result.reason === 'per-course'
          ? `You've already left ${TIP_LIMITS.perCourse} tips on this course. Delete one to add another.`
          : `You've added ${TIP_LIMITS.perDay} tips today. Try again tomorrow.`;
      return { errors: { form: message }, values };
    }
  } catch (e) {
    logError('Adding a bidding tip failed', e);
    return { errors: { form: "We couldn't save your tip. Try again in a minute." }, values };
  }
  revalidatePath(coursePath(slug!));
  redirect(`${coursePath(slug!)}?done=tip-added#tips`);
}

/** Deletes a tip: the author's own, or any tip for an admin. */
export async function deleteTipAction(form: FormData): Promise<void> {
  const slug = slugOf(form) ?? '';
  const user = await requireUser(slug ? coursePath(slug) : '/academics');
  const id = idOf(form);
  let result: DeleteResult | 'failed' = 'not-found';
  if (id !== null) {
    try {
      result = await deleteTip(await getDb(), id, user);
    } catch (e) {
      logError('Deleting a bidding tip failed', e);
      result = 'failed';
    }
  }
  if (!slug) redirect('/academics');
  revalidatePath(coursePath(slug));
  const done = { deleted: 'tip-deleted', removed: 'tip-removed', 'not-found': 'tip-gone', 'not-allowed': 'not-allowed', failed: 'failed' }[result];
  redirect(`${coursePath(slug)}?done=${done}#tips`);
}
