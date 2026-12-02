// Student reviews on a professor's page: the reviews students tied to this
// professor on any course, shown as "MBA student", and a link to each course
// they teach so students can write one. Reviews are written on the course page,
// where the form lets the student pick the professor.

import Link from 'next/link';
import type { User } from '@/lib/types.ts';
import { getDb } from '@/lib/db/db.ts';
import { listProfessorReviews } from '@/lib/academics/reviews.ts';
import { Stars, Summary, reviewMeta } from './CourseReviews';

export default async function ProfessorReviews({ slug, name, user }: { slug: string; name: string; user: User }) {
  const db = await getDb();
  const page = await listProfessorReviews(db, slug, user.id);
  const reviews = page?.reviews ?? [];
  const courses = page?.courses ?? [];
  const now = new Date();

  return (
    <section className="section" aria-labelledby="reviews">
      <h2 id="reviews" className="heading-2">Student reviews on GSB OS</h2>
      {page && page.summary.count > 0 && <Summary summary={page.summary} />}

      {courses.length > 0 && (
        <div className="review-card">
          <h3 className="heading-3">Took a course with {name}?</h3>
          <p className="gso-help" style={{ margin: 0 }}>Pick the course to write your review. You can name {name} as your professor in the form.</p>
          <ul className="row" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {courses.map((c) => (
              <li key={c.slug}>
                <Link className="gso-btn gso-btn--secondary gso-btn--sm" href={`/academics/courses/${c.slug}#reviews`}>
                  Review {c.code}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {reviews.length === 0 ? (
        <div className="gso-empty">
          <h3 className="gso-empty__title">No reviews of {name} yet</h3>
          <p className="gso-empty__body">
            {courses.length > 0 ? 'Be the first to review one of their courses.' : 'Reviews appear here when students name them on a course review.'}
          </p>
        </div>
      ) : (
        <ol className="review-list" aria-label={`Reviews of ${name}`}>
          {reviews.map((r) => (
            <li key={r.id} className="review">
              <div className="review__head">
                <Stars rating={r.rating} />
                <span className="sr-only">Rated {r.rating} out of 5.</span>
                <Link className="gso-link gso-code" href={`/academics/courses/${r.courseSlug}#review-${r.id}`}>{r.courseCode}</Link>
                {r.mine && <span className="gso-chip gso-chip--plain gso-chip--info">Your review</span>}
              </div>
              <p className="review__body">{r.body}</p>
              <p className="review__meta">{reviewMeta(r, now)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
