// Read queries for the Academics pages. They take the app's database (or a
// transaction, or a PGlite database in the tests) and return exactly the
// shapes the committed JSON in prototype/data/academics/ has, so the pages
// didn't change when the data moved into Postgres. Tables are defined in
// db/migrations/academics/001_academics.sql.

import { courseTopics } from './topics.ts';
import type { Db } from '../db/db.ts';
import { cleanInsights, cleanSyllabus } from './ai-text.ts';
import type { CourseDetail, CourseSummary } from './types.ts';

// Columns for one catalog card. Counts and flags are computed from the child
// tables so they always match the rows behind them. The comment count is the
// exception. It is stored, because the comments themselves never are.
const SUMMARY = `
  c.code, c.slug, c.title, c.subject, c.area, c.category, c.description as course_description,
  c.requirement_group, c.core_level, c.units,
  c.offered_2026_27, c.instructors_2026_27,
  c.rating_content, c.rating_teaching, c.rating_learning,
  (select count(*)::int from academics_evaluations e where e.course_id = c.id) as eval_terms,
  coalesce(m.comment_count, 0) as comment_count,
  coalesce((select array_agg(s.signal_id order by s.position) from academics_comment_signals s
            where s.course_id = c.id and s.position < 4), '{}') as top_signals,
  case when p.course_id is not null then json_build_object(
    'exam', p.exam, 'final_exam', p.final_exam, 'midterm', p.midterm, 'projects', p.projects,
    'group_project', p.group_project, 'format', p.format, 'grading_breakdown', p.grading_breakdown,
    'participation_pct', p.participation_pct, 'attendance_mandatory', p.attendance_mandatory,
    'pass_fail', p.pass_fail, 'open_to', p.open_to, 'csi_certificate', p.csi_certificate
  ) end as official,
  (select min(r.closed_round)::int from academics_elective_rounds r where r.course_id = c.id) as closed_round_best,
  exists (select 1 from academics_elective_rounds r
          where r.course_id = c.id and r.closed_round is null) as fills_in_mba2_rounds,
  i.course_id is not null as has_insights,
  y.course_id is not null as has_syllabus,
  y.ai_policy, y.cold_calling as syllabus_cold_calling`;

const FROM = `
  from academics_courses c
  left join academics_course_properties p on p.course_id = c.id
  left join academics_comment_stats m on m.course_id = c.id
  left join academics_comment_insights i on i.course_id = c.id
  left join academics_syllabus_facts y on y.course_id = c.id`;

// Everything else the course page shows, as JSON built in the database so a
// course page needs one round trip.
const DETAIL = `
  c.description, c.grading_basis, i.insights, y.facts as syllabus,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'instructor', e.instructor, 'term', e.term, 'comments', e.comment_count,
      'content', e.content_avg, 'teaching', e.teaching_avg, 'learning', e.learning_avg,
      'dist', jsonb_build_object('content', e.content_pct, 'teaching', e.teaching_pct, 'learning', e.learning_pct)
    ) order by e.term_sort, e.id)
    from academics_evaluations e where e.course_id = c.id), '[]') as evaluations,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.signal_id, 'label', s.label, 'mentions', s.mentions, 'negations', s.negations, 'share', s.share
    ) order by s.position)
    from academics_comment_signals s where s.course_id = c.id), '[]') as signals,
  coalesce(m.respondent_background, '{}') as respondent_background,
  coalesce(m.career_relevance, '{}') as career_relevance,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'round', r.registration_round, 'quarter', r.quarter, 'section', r.section,
      'instructor', r.primary_instructor, 'closed', r.rounds_closed
    ) order by r.id)
    from academics_elective_rounds r where r.course_id = c.id), '[]') as rounds,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'term', x.term, 'section', x.section, 'instructors', x.instructors, 'days', x.days,
      'time', trim(both '–' from x.start_time || '–' || x.end_time), 'location', x.location,
      'enrolled', coalesce(x.enrolled::text, ''), 'capacity', coalesce(x.capacity::text, ''),
      'status', x.enroll_status
    ) order by x.id)
    from academics_sections x where x.course_id = c.id), '[]') as sections_2026_27,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'year', h.academic_year, 'quarter', h.quarter, 'section', h.section,
      'instructors', h.instructors, 'rating', h.section_eval_rating
    ) order by h.academic_year, h.id)
    from academics_section_history h where h.course_id = c.id), '[]') as history`;

type Row = Record<string, unknown>;

function toSummary(r: Row): CourseSummary {
  return {
    code: r.code as string,
    slug: r.slug as string,
    title: r.title as string,
    subject: r.subject as string,
    area: r.area as string | null,
    category: r.category as CourseSummary['category'],
    group: r.requirement_group as string | null,
    level: r.core_level as string | null,
    units: r.units as number | null,
    offered_2026_27: r.offered_2026_27 as CourseSummary['offered_2026_27'],
    instructors_2026_27: r.instructors_2026_27 as string[],
    rating: {
      content: r.rating_content as number | null,
      teaching: r.rating_teaching as number | null,
      learning: r.rating_learning as number | null,
    },
    eval_terms: r.eval_terms as number,
    comment_count: r.comment_count as number,
    top_signals: r.top_signals as string[],
    official: r.official as CourseSummary['official'],
    closed_round_best: r.closed_round_best as number | null,
    fills_in_mba2_rounds: r.fills_in_mba2_rounds as boolean,
    has_insights: r.has_insights as boolean,
    has_syllabus: r.has_syllabus as boolean,
    ai_policy: r.ai_policy as CourseSummary['ai_policy'],
    syllabus_cold_calling: r.syllabus_cold_calling as CourseSummary['syllabus_cold_calling'],
    topics: courseTopics({ subject: r.subject as string, title: r.title as string, description: r.course_description as string | null }),
  };
}

const LISTED = 'c.in_catalog and c.active';

/** Every course on the catalog page, ordered by course code. */
export async function selectCourses(db: Db): Promise<CourseSummary[]> {
  const rows = await db.query<Row>(`select ${SUMMARY} ${FROM} where ${LISTED} order by c.code collate "C"`);
  return rows.map(toSummary);
}

/** One catalog course with everything its page shows, or null if there is no such course. */
export async function selectCourse(db: Db, slug: string): Promise<CourseDetail | null> {
  const rows = await db.query<Row>(`select ${SUMMARY}, ${DETAIL} ${FROM} where ${LISTED} and c.slug = $1`, [slug]);
  const r = rows[0];
  if (!r) return null;
  return {
    ...toSummary(r),
    description: r.description as string | null,
    grading_basis: r.grading_basis as string | null,
    evaluations: r.evaluations as CourseDetail['evaluations'],
    signals: r.signals as CourseDetail['signals'],
    respondent_background: r.respondent_background as Record<string, number>,
    career_relevance: r.career_relevance as Record<string, number>,
    rounds: r.rounds as CourseDetail['rounds'],
    sections_2026_27: r.sections_2026_27 as CourseDetail['sections_2026_27'],
    history: r.history as CourseDetail['history'],
    // Cleaned again on every read, in case a row reached the table some other
    // way than the loader (SA-40). Clean rows come back unchanged.
    insights: r.insights ? cleanInsights(r.insights).value : null,
    syllabus: r.syllabus ? cleanSyllabus(r.syllabus).value : null,
  };
}

/** True once `npm run academics:load` has put the catalog in this database. */
export async function catalogLoaded(db: Db): Promise<boolean> {
  const rows = await db.query<{ loaded: boolean }>(
    'select exists (select 1 from academics_courses where in_catalog and active) as loaded',
  );
  return rows[0]?.loaded === true;
}
