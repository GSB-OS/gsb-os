// Checks for the course review and bidding tip forms (docs/modules/academics.md,
// "Server rules"). The server actions run these on every submit; the forms only
// repeat the length limits so the browser can answer faster.
//
// The data rules apply to what students write, too: no grades, bid points or
// bid results, and no phone numbers or email addresses (reviews are shown
// without the author's name). The screens below catch the obvious cases. They
// can't catch everything, so admins can still remove a review or tip.

export const REVIEW_LIMITS = { bodyMin: 20, bodyMax: 2000 } as const;
export const TIP_LIMITS = { bodyMin: 10, bodyMax: 500, perCourse: 3, perDay: 10 } as const;

export const QUARTERS = ['Winter', 'Spring', 'Summer', 'Autumn'] as const;

export type ReviewInput = { rating: unknown; body: unknown; termTaken: unknown; professorId: unknown };
export type ReviewFields = { rating: number; body: string; termTaken: string | null; professorId: number | null };
export type ReviewField = 'rating' | 'body' | 'termTaken' | 'professorId';

export type TipFields = { body: string };

export type Checked<T, F extends string> =
  | { ok: true; value: T }
  | { ok: false; errors: Partial<Record<F, string>> };

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const n = (count: number) => count.toLocaleString('en-US');

/** Trimmed, with Windows line endings made plain and runs of 3+ blank lines cut to one. */
export function cleanBody(raw: unknown): string {
  return text(raw).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * The quarters a student can say they took the course in, newest first: the
 * current quarter and the 11 before it (three academic years). Stanford's
 * quarters start in late September (Autumn), January (Winter), late March
 * (Spring) and late June (Summer).
 */
export function termOptions(now: Date = new Date()): string[] {
  const month = now.getMonth(); // 0 = January
  let year = now.getFullYear();
  let q = month >= 8 ? 3 : month >= 5 ? 2 : month >= 2 ? 1 : 0; // Autumn, Summer, Spring, Winter
  const terms: string[] = [];
  for (let i = 0; i < 12; i++) {
    terms.push(`${QUARTERS[q]} ${year}`);
    q -= 1;
    if (q < 0) {
      q = 3;
      year -= 1;
    }
  }
  return terms;
}

// A phone number: 10 or more digits in one run of digits and separators.
const PHONE = /(?:\+?\d[\s().-]*){10,}/;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PAYMENT = /\b(?:venmo|zelle|cash\s?app|paypal)\b/i;
// "my GPA", "I got an A-", "got a B+ in": a student's own result. Course-level
// talk ("graded on a curve", "pass/fail") is fine.
const OWN_RESULT = /\bgpa\b|\bmy (?:final )?grade\b|\bgot an? [a-df][+-]?(?![a-z])/i;
// "bid 1,500 points", "it went for 900 pts": points or prices are bid results.
const BID_POINTS = /\b\d[\d,]*\s*(?:bid\s*)?(?:points?|pts)\b|\bbid(?:ding)?\s+\d/i;

/** Why review or tip text can't be posted, or null if it's fine. */
export function textProblem(body: string, { tip = false } = {}): string | null {
  const t = body.normalize('NFKC');
  if (PHONE.test(t)) return 'Remove the phone number. Reviews and tips are shown without your name.';
  if (EMAIL.test(t)) return 'Remove the email address. Reviews and tips are shown without your name.';
  if (PAYMENT.test(t)) return 'Remove the payment details.';
  if (OWN_RESULT.test(t)) return 'Keep it about the course, not your own results.';
  if (tip && BID_POINTS.test(t)) return 'Share general advice, such as when it clears. Don’t post bid points or results.';
  return null;
}

function bodyProblem(body: string, min: number, max: number): string | null {
  if (!body) return 'Write a few words first.';
  if (body.length < min) return `Write at least ${min} characters.`;
  if (body.length > max) return `Use ${n(max)} characters or fewer. You have ${n(body.length)}.`;
  return null;
}

/**
 * Checks the review form. `professorIds` are the course's professors, so a
 * review can only name someone who teaches it. `now` sets which terms count.
 */
export function validateReview(
  input: ReviewInput,
  { professorIds, now = new Date() }: { professorIds: readonly number[]; now?: Date },
): Checked<ReviewFields, ReviewField> {
  const errors: Partial<Record<ReviewField, string>> = {};

  const ratingText = text(input.rating).trim();
  const rating = /^[1-5]$/.test(ratingText) ? Number(ratingText) : null;
  if (rating === null) errors.rating = 'Pick a rating from 1 to 5 stars.';

  const body = cleanBody(input.body);
  const problem = bodyProblem(body, REVIEW_LIMITS.bodyMin, REVIEW_LIMITS.bodyMax) ?? textProblem(body);
  if (problem) errors.body = problem;

  const term = text(input.termTaken).trim();
  if (term && !termOptions(now).includes(term)) errors.termTaken = 'Pick a term from the list.';

  const professorText = text(input.professorId).trim();
  const professorId = /^\d+$/.test(professorText) ? Number(professorText) : null;
  if (professorText && (professorId === null || !professorIds.includes(professorId))) {
    errors.professorId = 'Pick a professor from the list.';
  }

  if (Object.keys(errors).length > 0 || rating === null) return { ok: false, errors };
  return { ok: true, value: { rating, body, termTaken: term || null, professorId } };
}

/** Checks the bidding tip form. */
export function validateTip(input: { body: unknown }): Checked<TipFields, 'body'> {
  const body = cleanBody(input.body);
  const problem = bodyProblem(body, TIP_LIMITS.bodyMin, TIP_LIMITS.bodyMax) ?? textProblem(body, { tip: true });
  return problem ? { ok: false, errors: { body: problem } } : { ok: true, value: { body } };
}

const DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const DATE_WITH_YEAR = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/**
 * When something was posted, per the writing guide: "just now", "5 min ago",
 * "2 h ago", "yesterday", "3 days ago", then the date ("Thu, Nov 12"), with
 * the year once it's not this year.
 */
export function formatPosted(date: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days <= 7) return `${days} days ago`;
  const sameYear = DATE_WITH_YEAR.format(date).slice(-4) === DATE_WITH_YEAR.format(now).slice(-4);
  return sameYear ? DATE.format(date) : DATE_WITH_YEAR.format(date);
}

/** "4.3 (27 reviews)", "5.0 (1 review)" or "No ratings yet". */
export function ratingLabel(average: number | null, count: number): string {
  if (average === null || count === 0) return 'No ratings yet';
  return `${average.toFixed(1)} (${count} ${count === 1 ? 'review' : 'reviews'})`;
}
