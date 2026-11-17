'use client';
// The review form on a course page: 1 to 5 stars, the review, and optionally
// the professor and term. It posts a new review or updates the student's own
// (one per student per course). saveReviewAction checks everything again and
// keeps what the student typed if something's wrong.

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { CircleX, Star } from 'lucide-react';
import { saveReviewAction, type ReviewFormState } from '@/lib/academics/actions.ts';
import { REVIEW_LIMITS } from '@/lib/academics/validation.ts';

export type OwnReview = { rating: number; body: string; termTaken: string | null; professorId: number | null };

type Props = {
  slug: string;
  courseCode: string;
  professors: { id: number; name: string }[];
  terms: string[];
  mine: OwnReview | null;
};

const STARS = [1, 2, 3, 4, 5] as const;

export default function ReviewForm({ slug, courseCode, professors, terms, mine }: Props) {
  const [state, formAction, saving] = useActionState<ReviewFormState, FormData>(saveReviewAction, null);
  // Controlled, so a server error keeps the student's choices. React resets a
  // form after each action, and selects don't reliably go back to defaultValue.
  const [rating, setRating] = useState(mine ? String(mine.rating) : '');
  const [hover, setHover] = useState<number | null>(null);
  const [professorId, setProfessorId] = useState(mine?.professorId ? String(mine.professorId) : '');
  const [termTaken, setTermTaken] = useState(mine?.termTaken ?? '');
  useEffect(() => {
    if (!state) return;
    setRating(state.values.rating);
    setProfessorId(state.values.professorId);
    setTermTaken(state.values.termTaken);
  }, [state]);

  const errors = state?.errors ?? {};
  const body = state?.values.body ?? mine?.body ?? '';
  const lit = hover ?? (Number(rating) || 0);
  // Keep a term saved earlier selectable even once it's older than the list.
  const termList = termTaken && !terms.includes(termTaken) ? [...terms, termTaken] : terms;
  const describe = (...ids: (string | false)[]) => ids.filter(Boolean).join(' ') || undefined;

  return (
    <form action={formAction} className="review-form" noValidate>
      <input type="hidden" name="slug" value={slug} />
      {errors.form && (
        <div className="gso-alert gso-alert--error" role="alert">
          <CircleX aria-hidden="true" />
          <div>
            <p className="gso-alert__title">{mine ? "Couldn't update your review" : "Couldn't post your review"}</p>
            <p className="gso-alert__body">{errors.form}</p>
          </div>
        </div>
      )}

      <fieldset className="gso-field review-form__rating" aria-describedby={errors.rating ? 'review-rating-error' : undefined}>
        <legend className="gso-label">Your rating</legend>
        <div className="gso-rating-input" onMouseLeave={() => setHover(null)}>
          {STARS.map((n) => (
            <span key={n}>
              <input
                type="radio"
                id={`review-rating-${n}`}
                name="rating"
                value={n}
                checked={rating === String(n)}
                onChange={() => setRating(String(n))}
                aria-invalid={errors.rating ? true : undefined}
              />
              <label htmlFor={`review-rating-${n}`} className={n <= lit ? 'is-on' : undefined} onMouseEnter={() => setHover(n)}>
                <Star aria-hidden="true" />
                <span className="sr-only">{n === 1 ? '1 star' : `${n} stars`}</span>
              </label>
            </span>
          ))}
        </div>
        {errors.rating && <p id="review-rating-error" className="gso-error">{errors.rating}</p>}
      </fieldset>

      <div className="gso-field">
        <label className="gso-label" htmlFor="review-body">Your review</label>
        <textarea
          id="review-body"
          name="body"
          className="gso-textarea"
          rows={6}
          defaultValue={body}
          minLength={REVIEW_LIMITS.bodyMin}
          maxLength={REVIEW_LIMITS.bodyMax}
          placeholder="What was the workload like, and who should take it?"
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={describe('review-body-help', !!errors.body && 'review-body-error')}
        />
        <p id="review-body-help" className="gso-help">
          {REVIEW_LIMITS.bodyMin} to {REVIEW_LIMITS.bodyMax.toLocaleString('en-US')} characters. Reviews are shown without your name.
        </p>
        {errors.body && <p id="review-body-error" className="gso-error">{errors.body}</p>}
      </div>

      <div className="review-form__pair">
        {professors.length > 0 && (
          <div className="gso-field">
            <label className="gso-label" htmlFor="review-professor">
              Professor <span className="gso-optional">(optional)</span>
            </label>
            <select
              id="review-professor"
              name="professorId"
              className="gso-select"
              value={professorId}
              onChange={(e) => setProfessorId(e.target.value)}
              aria-invalid={errors.professorId ? true : undefined}
              aria-describedby={errors.professorId ? 'review-professor-error' : undefined}
            >
              <option value="">Not saying</option>
              {professors.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {errors.professorId && <p id="review-professor-error" className="gso-error">{errors.professorId}</p>}
          </div>
        )}
        <div className="gso-field">
          <label className="gso-label" htmlFor="review-term">
            Term you took it <span className="gso-optional">(optional)</span>
          </label>
          <select
            id="review-term"
            name="termTaken"
            className="gso-select"
            value={termTaken}
            onChange={(e) => setTermTaken(e.target.value)}
            aria-invalid={errors.termTaken ? true : undefined}
            aria-describedby={errors.termTaken ? 'review-term-error' : undefined}
          >
            <option value="">Not saying</option>
            {termList.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          {errors.termTaken && <p id="review-term-error" className="gso-error">{errors.termTaken}</p>}
        </div>
      </div>

      <div className="row">
        <button type="submit" className="gso-btn gso-btn--primary" disabled={saving}>
          {saving ? 'Saving…' : mine ? 'Update review' : 'Post review'}
        </button>
        {mine && (
          <Link className="gso-btn gso-btn--ghost" href={`/academics/courses/${slug}?delete=review#reviews`}>
            Delete review
          </Link>
        )}
      </div>
      <p className="sr-only" aria-live="polite">{saving ? `Saving your review of ${courseCode}` : ''}</p>
    </form>
  );
}
