// The student-written part of a course page: the rating summary, the
// student's own review form, everyone's reviews, and the bidding tips.
// Reviews and tips are shown without names ("MBA student").
//
// `done` is the notice to show after a form posts (?done=...), and `confirm`
// asks before a delete (?delete=review, ?delete=review-12, ?delete=tip-7), in
// the page rather than in a browser dialog (voice-and-writing.md).

import Link from 'next/link';
import { CircleCheck, CircleX, Info, Star, TriangleAlert } from 'lucide-react';
import type { User } from '@/lib/types.ts';
import { getDb } from '@/lib/db/db.ts';
import { deleteReviewAction, deleteTipAction } from '@/lib/academics/actions.ts';
import { courseRef, listReviews, listTips, type RatingSummary, type Review, type Tip } from '@/lib/academics/reviews.ts';
import { formatPosted, termOptions } from '@/lib/academics/validation.ts';
import ReviewForm from './ReviewForm';
import TipForm from './TipForm';

type Notice = { tone: 'success' | 'info' | 'error'; text: string };

const NOTICES: Record<string, Notice & { section: 'reviews' | 'tips' }> = {
  'review-posted': { tone: 'success', text: 'Review posted.', section: 'reviews' },
  'review-updated': { tone: 'success', text: 'Review updated.', section: 'reviews' },
  'review-deleted': { tone: 'success', text: 'Review deleted.', section: 'reviews' },
  'review-removed': { tone: 'success', text: 'Review removed.', section: 'reviews' },
  'review-gone': { tone: 'info', text: 'That review was already deleted.', section: 'reviews' },
  'tip-added': { tone: 'success', text: 'Tip added.', section: 'tips' },
  'tip-deleted': { tone: 'success', text: 'Tip deleted.', section: 'tips' },
  'tip-removed': { tone: 'success', text: 'Tip removed.', section: 'tips' },
  'tip-gone': { tone: 'info', text: 'That tip was already deleted.', section: 'tips' },
  'not-allowed': { tone: 'error', text: 'You can delete only your own reviews and tips.', section: 'reviews' },
  failed: { tone: 'error', text: "We couldn't delete that. Try again in a minute.", section: 'reviews' },
};

const ICONS = { success: CircleCheck, info: Info, error: CircleX };

function NoticeAlert({ notice }: { notice: Notice }) {
  const Icon = ICONS[notice.tone];
  return (
    <div className={`gso-alert gso-alert--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
      <Icon aria-hidden="true" />
      <p className="gso-alert__title">{notice.text}</p>
    </div>
  );
}

export function Stars({ rating, size }: { rating: number; size?: 'lg' }) {
  return (
    <span className={`gso-stars${size === 'lg' ? ' review-stars--lg' : ''}`} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={n <= Math.round(rating) ? 'is-on' : undefined} />
      ))}
    </span>
  );
}

export function Summary({ summary }: { summary: RatingSummary }) {
  if (summary.count === 0 || summary.average === null) return <p className="gso-help">No ratings yet</p>;
  const label = `Rated ${summary.average.toFixed(1)} out of 5 from ${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`;
  const most = Math.max(...summary.counts);
  return (
    <div className="review-summary">
      <div className="gso-rating" role="img" aria-label={label}>
        <Stars rating={summary.average} size="lg" />
        <span className="gso-rating__value">{summary.average.toFixed(1)}</span>
        <span className="gso-rating__count">({summary.count} {summary.count === 1 ? 'review' : 'reviews'})</span>
      </div>
      <dl className="review-dist">
        {[5, 4, 3, 2, 1].map((stars) => {
          const n = summary.counts[stars - 1];
          return (
            <div key={stars} className="review-dist__row">
              <dt>{stars === 1 ? '1 star' : `${stars} stars`}</dt>
              <dd>
                <span className="review-dist__bar" aria-hidden="true">
                  <span style={{ width: `${most ? (n / most) * 100 : 0}%` }} />
                </span>
                <span className="review-dist__n">{n}</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function ConfirmDelete(props: {
  title: string;
  body: string;
  action: (form: FormData) => Promise<void>;
  id: number;
  slug: string;
  button: string;
  keep: string;
  anchor: string;
}) {
  return (
    <div className="gso-alert gso-alert--warning" role="alert">
      <TriangleAlert aria-hidden="true" />
      <div className="review-confirm">
        <p className="gso-alert__title">{props.title}</p>
        <p className="gso-alert__body">{props.body}</p>
        <form action={props.action} className="row">
          <input type="hidden" name="id" value={props.id} />
          <input type="hidden" name="slug" value={props.slug} />
          <button type="submit" className="gso-btn gso-btn--danger">{props.button}</button>
          <Link className="gso-btn gso-btn--secondary" href={`/academics/courses/${props.slug}#${props.anchor}`}>
            {props.keep}
          </Link>
        </form>
      </div>
    </div>
  );
}

export function reviewMeta(r: Review, now: Date): string {
  const parts = ['MBA student'];
  if (r.termTaken) parts.push(r.termTaken);
  if (r.professorName) parts.push(r.professorName);
  const edited = r.updatedAt.getTime() - r.createdAt.getTime() > 60_000;
  parts.push(edited ? `edited ${formatPosted(r.updatedAt, now)}` : formatPosted(r.createdAt, now));
  return parts.join(' · ');
}

export default async function CourseReviews({
  slug,
  user,
  done,
  confirm,
}: {
  slug: string;
  user: User;
  done?: string;
  confirm?: string;
}) {
  const db = await getDb();
  const course = await courseRef(db, slug);
  if (!course) return null;
  const [{ summary, reviews }, { tips, total }] = await Promise.all([
    listReviews(db, course.id, user.id),
    listTips(db, course.id, user.id),
  ]);
  const now = new Date();
  const isAdmin = user.role === 'admin';
  const mine = reviews.find((r) => r.mine) ?? null;
  const notice = done ? NOTICES[done] : undefined;
  const confirmReviewId = confirm === 'review' ? mine?.id : /^review-\d+$/.test(confirm ?? '') ? Number(confirm!.slice(7)) : null;
  const confirmTipId = /^tip-\d+$/.test(confirm ?? '') ? Number(confirm!.slice(4)) : null;

  return (
    <div className="reviews-tips">
      <section className="section" aria-labelledby="reviews">
        <h2 id="reviews" className="heading-2">Student reviews on GSB OS</h2>
        {notice?.section === 'reviews' && <NoticeAlert notice={notice} />}
        <div className="review-card">
          <h3 className="heading-3">{mine ? 'Your review' : 'Write a review'}</h3>
          {mine && confirmReviewId === mine.id ? (
            <ConfirmDelete
              title={`Delete your review of ${course.title}?`}
              body="Your rating will be removed from the average. This can't be undone."
              action={deleteReviewAction}
              id={mine.id}
              slug={slug}
              button="Delete review"
              keep="Keep review"
              anchor="reviews"
            />
          ) : (
            <ReviewForm
              slug={slug}
              courseCode={course.code}
              professors={course.professors}
              terms={termOptions(now)}
              mine={mine && { rating: mine.rating, body: mine.body, termTaken: mine.termTaken, professorId: mine.professorId }}
            />
          )}
        </div>

        {summary.count > 0 && <Summary summary={summary} />}

        {reviews.length === 0 ? (
          <div className="gso-empty">
            <h3 className="gso-empty__title">No reviews yet</h3>
            <p className="gso-empty__body">Took this course? Be the first to review it.</p>
          </div>
        ) : (
          <ol className="review-list" aria-label={`Reviews of ${course.code}`}>
            {reviews.map((r) => (
              <li key={r.id} className="review" id={`review-${r.id}`}>
                <div className="review__head">
                  <Stars rating={r.rating} />
                  <span className="sr-only">Rated {r.rating} out of 5.</span>
                  {r.mine && <span className="gso-chip gso-chip--plain gso-chip--info">Your review</span>}
                </div>
                <p className="review__body">{r.body}</p>
                <p className="review__meta">{reviewMeta(r, now)}</p>
                {isAdmin && !r.mine && (confirmReviewId === r.id ? (
                  <ConfirmDelete
                    title="Remove this review?"
                    body="It's deleted for everyone, and its rating leaves the average. This can't be undone."
                    action={deleteReviewAction}
                    id={r.id}
                    slug={slug}
                    button="Remove review"
                    keep="Keep review"
                    anchor={`review-${r.id}`}
                  />
                ) : (
                  <Link className="gso-link review__action" href={`/academics/courses/${slug}?delete=review-${r.id}#review-${r.id}`}>
                    Remove review
                  </Link>
                ))}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="section" aria-labelledby="tips">
        <h2 id="tips" className="heading-2">Bidding tips</h2>
        {notice?.section === 'tips' && <NoticeAlert notice={notice} />}
        <div className="review-card">
          <h3 className="heading-3">Add a tip</h3>
          <TipForm slug={slug} />
        </div>

        {tips.length === 0 ? (
          <div className="gso-empty">
            <h3 className="gso-empty__title">No tips yet</h3>
            <p className="gso-empty__body">Know when this course clears? Share a tip.</p>
          </div>
        ) : (
          <ul className="review-list" aria-label={`Bidding tips for ${course.code}`}>
            {tips.map((t: Tip) => (
              <li key={t.id} className="review" id={`tip-${t.id}`}>
                <p className="review__body">{t.body}</p>
                <p className="review__meta">
                  {t.mine ? 'Your tip' : 'MBA student'} · {formatPosted(t.createdAt, now)}
                </p>
                {(t.mine || isAdmin) && (confirmTipId === t.id ? (
                  <ConfirmDelete
                    title={t.mine ? 'Delete your tip?' : 'Remove this tip?'}
                    body={t.mine ? "This can't be undone." : "It's deleted for everyone. This can't be undone."}
                    action={deleteTipAction}
                    id={t.id}
                    slug={slug}
                    button={t.mine ? 'Delete tip' : 'Remove tip'}
                    keep="Keep tip"
                    anchor={`tip-${t.id}`}
                  />
                ) : (
                  <Link className="gso-link review__action" href={`/academics/courses/${slug}?delete=tip-${t.id}#tip-${t.id}`}>
                    {t.mine ? 'Delete tip' : 'Remove tip'}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        )}
        {total > tips.length && (
          <p className="gso-help">Showing the newest {tips.length} of {total} tips.</p>
        )}
      </section>
    </div>
  );
}
