// Course reviews and bidding tips: the student-written part of Academics
// (docs/modules/academics.md, "Server rules"). Every function takes the
// database, so tests can pass PGlite.
//
// - One review per student per course. Saving again updates it.
// - Reviews and tips are shown without the author's name ("MBA student").
//   user_id is stored only for one-review-per-student, editing and deleting,
//   and never leaves this file: readers get a `mine` flag instead.
// - Authors can delete their own. Admins can remove anyone's.
// - Average rating and count are computed on read, never stored.
// - Tips are capped per student per course and per day (cost controls).
// - Deleting an account deletes both (lib/academics/account.ts).

import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { TIP_LIMITS, type ReviewFields } from './validation.ts';

export type CourseRef = { id: number; slug: string; code: string; title: string; professors: { id: number; name: string }[] };

export type Review = {
  id: number;
  rating: number;
  body: string;
  termTaken: string | null;
  professorName: string | null;
  professorId: number | null;
  createdAt: Date;
  updatedAt: Date;
  /** Written by the student viewing the page. */
  mine: boolean;
};

export type RatingSummary = {
  average: number | null;
  count: number;
  /** How many reviews gave 1, 2, 3, 4 and 5 stars, in that order. */
  counts: [number, number, number, number, number];
};

export type Tip = { id: number; body: string; createdAt: Date; mine: boolean };

/** How many tips a course page lists, newest first. */
export const TIPS_SHOWN = 50;

/** A listed course and its professors, or null if there's no such course. */
export async function courseRef(db: Db, slug: string): Promise<CourseRef | null> {
  const [c] = await db.query<{ id: number; slug: string; code: string; title: string }>(
    'select id, slug, code, title from academics_courses where slug = $1 and in_catalog and active',
    [slug],
  );
  if (!c) return null;
  const professors = await db.query<{ id: number; name: string }>(
    `select distinct p.id, p.name
       from academics_course_professors cp join academics_professors p on p.id = cp.professor_id
      where cp.course_id = $1
      order by p.name`,
    [c.id],
  );
  return { ...c, professors };
}

type ReviewRow = {
  id: number;
  rating: number;
  body: string;
  term_taken: string | null;
  professor_id: number | null;
  professor_name: string | null;
  created_at: Date;
  updated_at: Date;
  mine: boolean;
};

const toReview = (r: ReviewRow): Review => ({
  id: r.id,
  rating: r.rating,
  body: r.body,
  termTaken: r.term_taken,
  professorId: r.professor_id,
  professorName: r.professor_name,
  createdAt: new Date(r.created_at),
  updatedAt: new Date(r.updated_at),
  mine: r.mine,
});

/**
 * A course's reviews, newest first, with the viewer's own review marked, and
 * the average and count. The author is never returned.
 */
export async function listReviews(
  db: Db,
  courseId: number,
  viewerId: number,
): Promise<{ summary: RatingSummary; reviews: Review[] }> {
  const rows = await db.query<ReviewRow>(
    `select r.id, r.rating, r.body, r.term_taken, r.professor_id, p.name as professor_name,
            r.created_at, r.updated_at, r.user_id = $2 as mine
       from academics_course_reviews r left join academics_professors p on p.id = r.professor_id
      where r.course_id = $1
      order by r.updated_at desc, r.id desc`,
    [courseId, viewerId],
  );
  const reviews = rows.map(toReview);
  const counts: RatingSummary['counts'] = [0, 0, 0, 0, 0];
  for (const r of reviews) counts[r.rating - 1] += 1;
  const count = reviews.length;
  const average = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : null;
  return { summary: { average, count, counts }, reviews };
}

export type ProfessorReview = Review & { courseCode: string; courseSlug: string; courseTitle: string };
export type ReviewableCourse = { slug: string; code: string; title: string };

/**
 * A professor's page: the reviews students tied to them on any course (the
 * author is never returned), the average and count, and the listed courses
 * they teach or taught, which link to each course's review form. Null if
 * there's no professor with that slug.
 */
export async function listProfessorReviews(
  db: Db,
  professorSlug: string,
  viewerId: number,
): Promise<{ summary: RatingSummary; reviews: ProfessorReview[]; courses: ReviewableCourse[] } | null> {
  const [prof] = await db.query<{ id: number }>('select id from academics_professors where slug = $1', [professorSlug]);
  if (!prof) return null;
  const rows = await db.query<ReviewRow & { course_code: string; course_slug: string; course_title: string }>(
    `select r.id, r.rating, r.body, r.term_taken, r.professor_id, p.name as professor_name,
            r.created_at, r.updated_at, r.user_id = $2 as mine,
            c.code as course_code, c.slug as course_slug, c.title as course_title
       from academics_course_reviews r
       join academics_professors p on p.id = r.professor_id
       join academics_courses c on c.id = r.course_id
      where r.professor_id = $1 and c.in_catalog and c.active
      order by r.updated_at desc, r.id desc`,
    [prof.id, viewerId],
  );
  const reviews = rows.map((r) => ({ ...toReview(r), courseCode: r.course_code, courseSlug: r.course_slug, courseTitle: r.course_title }));
  const counts: RatingSummary['counts'] = [0, 0, 0, 0, 0];
  for (const r of reviews) counts[r.rating - 1] += 1;
  const count = reviews.length;
  const average = count ? reviews.reduce((sum, r) => sum + r.rating, 0) / count : null;
  const courses = await db.query<ReviewableCourse>(
    `select distinct c.slug, c.code, c.title
       from academics_course_professors cp join academics_courses c on c.id = cp.course_id
      where cp.professor_id = $1 and c.in_catalog and c.active
      order by c.code`,
    [prof.id],
  );
  return { summary: { average, count, counts }, reviews, courses };
}

export type StudentRating = { average: number; count: number };

/** Average rating and count for every course with at least one review, by course slug (for catalog cards). */
export async function ratingsBySlug(db: Db): Promise<Record<string, StudentRating>> {
  const rows = await db.query<{ slug: string; average: number; count: number }>(
    `select c.slug, avg(r.rating)::float8 as average, count(*)::int as count
       from academics_course_reviews r join academics_courses c on c.id = r.course_id
      group by c.slug`,
  );
  return Object.fromEntries(rows.map((r) => [r.slug, { average: Number(r.average), count: r.count }]));
}

/**
 * Posts the student's review of a course, or updates it if they already wrote
 * one (one per student per course). `fields` must come from validateReview,
 * which checked the professor against this course.
 */
export async function saveReview(
  db: Db,
  { courseId, userId, fields }: { courseId: number; userId: number; fields: ReviewFields },
): Promise<{ id: number; created: boolean }> {
  const [existing] = await db.query<{ id: number }>(
    'select id from academics_course_reviews where course_id = $1 and user_id = $2',
    [courseId, userId],
  );
  const [row] = await db.query<{ id: number }>(
    `insert into academics_course_reviews (course_id, user_id, rating, body, term_taken, professor_id)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (course_id, user_id) do update set
       rating = excluded.rating, body = excluded.body, term_taken = excluded.term_taken,
       professor_id = excluded.professor_id, updated_at = now()
     returning id`,
    [courseId, userId, fields.rating, fields.body, fields.termTaken, fields.professorId],
  );
  return { id: row.id, created: !existing };
}

/** 'deleted' by its author, 'removed' by an admin who didn't write it. */
export type DeleteResult = 'deleted' | 'removed' | 'not-found' | 'not-allowed';

function deletion(user: Pick<User, 'id' | 'role'>, authorId: number): DeleteResult {
  if (user.id === authorId) return 'deleted';
  return user.role === 'admin' ? 'removed' : 'not-allowed';
}

/** Deletes a review if `user` wrote it or is an admin. */
export async function deleteReview(db: Db, reviewId: number, user: Pick<User, 'id' | 'role'>): Promise<DeleteResult> {
  const [row] = await db.query<{ user_id: number }>('select user_id from academics_course_reviews where id = $1', [reviewId]);
  if (!row) return 'not-found';
  const result = deletion(user, row.user_id);
  if (result !== 'not-allowed') await db.query('delete from academics_course_reviews where id = $1', [reviewId]);
  return result;
}

/** A course's newest tips, with the viewer's own marked. The author is never returned. */
export async function listTips(db: Db, courseId: number, viewerId: number): Promise<{ tips: Tip[]; total: number }> {
  const rows = await db.query<{ id: number; body: string; created_at: Date; mine: boolean; total: number }>(
    `select id, body, created_at, user_id = $2 as mine, count(*) over ()::int as total
       from academics_bidding_tips where course_id = $1
      order by created_at desc, id desc limit $3`,
    [courseId, viewerId, TIPS_SHOWN],
  );
  return {
    tips: rows.map((r) => ({ id: r.id, body: r.body, createdAt: new Date(r.created_at), mine: r.mine })),
    total: rows[0]?.total ?? 0,
  };
}

export type AddTipResult = { ok: true; id: number } | { ok: false; reason: 'per-course' | 'per-day' };

/**
 * Adds a tip unless the student is at a limit: TIP_LIMITS.perCourse on this
 * course, or TIP_LIMITS.perDay across all courses in the last 24 hours. The
 * check and the insert run in one transaction that locks the student's user
 * row, so two submits at once can't both slip under a limit.
 */
export async function addTip(
  db: Db,
  { courseId, userId, body, now = new Date() }: { courseId: number; userId: number; body: string; now?: Date },
): Promise<AddTipResult> {
  return db.transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [userId]);
    const [{ on_course, today }] = await tx.query<{ on_course: number; today: number }>(
      `select count(*) filter (where course_id = $2)::int as on_course,
              count(*) filter (where created_at > $3)::int as today
         from academics_bidding_tips where user_id = $1`,
      [userId, courseId, new Date(now.getTime() - 24 * 60 * 60 * 1000)],
    );
    if (on_course >= TIP_LIMITS.perCourse) return { ok: false, reason: 'per-course' } as const;
    if (today >= TIP_LIMITS.perDay) return { ok: false, reason: 'per-day' } as const;
    const [row] = await tx.query<{ id: number }>(
      'insert into academics_bidding_tips (course_id, user_id, body, created_at) values ($1, $2, $3, $4) returning id',
      [courseId, userId, body, now],
    );
    return { ok: true, id: row.id } as const;
  });
}

/** Deletes a tip if `user` wrote it or is an admin. */
export async function deleteTip(db: Db, tipId: number, user: Pick<User, 'id' | 'role'>): Promise<DeleteResult> {
  const [row] = await db.query<{ user_id: number }>('select user_id from academics_bidding_tips where id = $1', [tipId]);
  if (!row) return 'not-found';
  const result = deletion(user, row.user_id);
  if (result !== 'not-allowed') await db.query('delete from academics_bidding_tips where id = $1', [tipId]);
  return result;
}
