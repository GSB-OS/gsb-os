// Loads the Academics reference data into Postgres (`npm run academics:load`).
//
// It reads only files that are in git, so it works the same on a fresh clone:
// the five public CSVs in data/academics/ (courses, sections, professors, who
// teaches what, GSBGEN 390 sponsors) and the JSON that
// scripts/academics/build_app_data.py writes to prototype/data/academics/. That
// JSON holds course-level aggregates only (evaluation scores per instructor and
// term, comment counts, answer counts, lottery rounds, section history, AI
// summaries and syllabus facts). No comment text reaches the database.
//
// Everything runs in one transaction, so a failed load leaves the old data in
// place, and running it twice gives the same result.
//
// Courses and professors are updated in place by code and slug, so their ids
// stay the same between loads and student reviews and tips keep pointing at
// the right course. A course that drops out of the sources is deleted only if
// nobody reviewed it or left a tip. Otherwise it's marked inactive and hidden
// from the catalog. Every other reference table is emptied and filled again.
// The loader never writes to academics_course_reviews or academics_bidding_tips.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from '../db/db.ts';
import { cleanInsights, cleanSyllabus, type Cleaned } from './ai-text.ts';
import type { CourseDetail, CourseSummary } from './types.ts';

export interface LoadOptions {
  /** Folder with the public CSVs (data/academics). */
  dataDir: string;
  /** Folder with the JSON build_app_data.py writes (prototype/data/academics). */
  appDataDir: string;
  /** Called for each AI-written row the load leaves out (SA-40). Defaults to a console warning. */
  onRejected?: (rejected: RejectedAiRow) => void;
}

/** An AI summary or syllabus row that wasn't plain prose or had the wrong shape, so it wasn't loaded. */
export interface RejectedAiRow {
  code: string;
  kind: 'insights' | 'syllabus';
  flags: string[];
}

export interface TableCount {
  table: string;
  source: string;
  rows: number;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The committed source folders. */
export const DEFAULT_SOURCES: LoadOptions = {
  dataDir: path.join(ROOT, 'data', 'academics'),
  appDataDir: path.join(ROOT, 'prototype', 'data', 'academics'),
};

/** The CSVs the loader reads. Each one is public and committed. */
export const PUBLIC_CSVS = [
  'courses.csv', 'professors.csv', 'course_professors.csv', 'sections.csv', 'gsbgen390-sponsors.csv',
] as const;

const COURSE_JSON = 'prototype/data/academics/courses/*.json';

/** Where each reference table's rows come from, for academics_data_loads. All of them are in git. */
export const TABLE_SOURCES: Record<string, string> = {
  academics_courses: 'data/academics/courses.csv + prototype/data/academics/courses.json',
  academics_professors: 'data/academics/professors.csv',
  academics_course_professors: 'data/academics/course_professors.csv',
  academics_sections: 'data/academics/sections.csv',
  academics_course_properties: `${COURSE_JSON} (official)`,
  academics_evaluations: `${COURSE_JSON} (evaluations)`,
  academics_comment_stats: `${COURSE_JSON} (comment_count, respondent_background, career_relevance)`,
  academics_comment_signals: `${COURSE_JSON} (signals)`,
  academics_comment_insights: `${COURSE_JSON} (insights)`,
  academics_syllabus_facts: `${COURSE_JSON} (syllabus)`,
  academics_elective_rounds: `${COURSE_JSON} (rounds)`,
  academics_section_history: `${COURSE_JSON} (history)`,
  academics_gsbgen390_sponsors: 'data/academics/gsbgen390-sponsors.csv',
};

/** Reference tables that are emptied and filled again on every load. */
const REPLACED_TABLES = [
  'academics_course_professors', 'academics_sections', 'academics_course_properties',
  'academics_evaluations', 'academics_comment_stats', 'academics_comment_signals',
  'academics_comment_insights', 'academics_syllabus_facts', 'academics_elective_rounds',
  'academics_section_history', 'academics_gsbgen390_sponsors',
];

// ---------- CSV ----------

/** Parses RFC 4180 CSV, where quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  if (!header) return [];
  return body
    .filter((r) => !(r.length === 1 && r[0] === ''))
    .map((r) => Object.fromEntries(header.map((h, j) => [h, r[j] ?? ''])));
}

async function readCsv(dir: string, name: string) {
  return parseCsv(await readFile(path.join(dir, name), 'utf8'));
}

// ---------- value helpers ----------

const text = (v: string | undefined) => (v ? v : null);
const int = (v: string | undefined) => (v && /^-?\d+$/.test(v.trim()) ? Number(v) : null);

const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

/** 'Sep 22, 2026' or '2026-09-22' to '2026-09-22'. Blank gives null. */
export function isoDate(v: string | undefined): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(v.trim());
  if (!m || !MONTHS[m[1]]) throw new Error(`Unrecognized date "${v}"`);
  return `${m[3]}-${MONTHS[m[1]]}-${m[2].padStart(2, '0')}`;
}

/** 'Winter 2025-2026' to 20251, the sort order build_app_data.py uses. */
export function termSort(term: string): number {
  const m = /^(\w+) (\d{4})-(\d{4})/.exec(term);
  if (!m) return 0;
  const order: Record<string, number> = { Autumn: 0, Winter: 1, Spring: 2, Summer: 3 };
  return Number(m[2]) * 10 + (order[m[1]] ?? 0);
}

// ---------- inserts ----------

type Columns = Record<string, string>; // column name to Postgres type
const CHUNK = 1000;
const q = (name: string) => `"${name}"`;

/**
 * Inserts rows in chunks of 1,000, each sent as one JSON parameter and expanded
 * with jsonb_to_recordset. That keeps a load to a few dozen round trips, which
 * matters on a remote database like Neon.
 */
async function insertRows(tx: Db, table: string, columns: Columns, rows: Record<string, unknown>[], conflict = '') {
  const names = Object.keys(columns);
  const list = names.map(q).join(', ');
  const spec = names.map((n) => `${q(n)} ${columns[n]}`).join(', ');
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK).map((r) => Object.fromEntries(names.map((n) => [n, r[n] ?? null])));
    await tx.query(
      `insert into ${table} (${list}) select ${list} from jsonb_to_recordset($1::jsonb) as x(${spec}) ${conflict}`,
      [JSON.stringify(chunk)],
    );
  }
}

function upsertClause(key: string, columns: Columns, extra: string[] = []) {
  const sets = Object.keys(columns).filter((n) => n !== key).map((n) => `${q(n)} = excluded.${q(n)}`);
  return `on conflict (${q(key)}) do update set ${[...sets, ...extra].join(', ')}`;
}

async function idMap(tx: Db, table: string, key: string) {
  const rows = await tx.query<{ id: number; key: string }>(`select id, ${q(key)} as key from ${table}`);
  return new Map(rows.map((r) => [r.key, r.id]));
}

/** Looks up a course id and fails loudly on a code the courses table doesn't have. */
/** The cleaned row if it had no flags, otherwise nothing (and a report of why). */
function acceptAiRow<T>(
  code: string, kind: RejectedAiRow['kind'], cleaned: Cleaned<T>,
  onRejected: LoadOptions['onRejected'] = warnRejected,
): { code: string; value: T }[] {
  if (cleaned.value && cleaned.flags.length === 0) return [{ code, value: cleaned.value }];
  onRejected({ code, kind, flags: cleaned.flags });
  return [];
}

function warnRejected({ code, kind, flags }: RejectedAiRow) {
  console.warn(`Academics load: left out the ${kind} for ${code}, it isn't plain text (SA-40): ${flags.slice(0, 5).join('; ')}`);
}

function courseIdFor(ids: Map<string, number>, source: string) {
  return (code: string) => {
    const id = ids.get(code);
    if (id === undefined) throw new Error(`${source}: course ${code} is not in courses.csv or the app catalog`);
    return id;
  };
}

// ---------- the load ----------

async function readSources({ dataDir, appDataDir }: LoadOptions) {
  const [courses, professors, courseProfessors, sections, sponsors] =
    await Promise.all(PUBLIC_CSVS.map((name) => readCsv(dataDir, name)));
  const index: CourseSummary[] = JSON.parse(await readFile(path.join(appDataDir, 'courses.json'), 'utf8'));
  const files = new Set(await readdir(path.join(appDataDir, 'courses')));
  const details: CourseDetail[] = [];
  for (const c of index) {
    if (!files.has(`${c.slug}.json`)) {
      throw new Error(`prototype/data/academics/courses/${c.slug}.json is missing. Run python3 scripts/academics/build_app_data.py first.`);
    }
    details.push(JSON.parse(await readFile(path.join(appDataDir, 'courses', `${c.slug}.json`), 'utf8')));
  }
  return { courses, professors, courseProfessors, sections, sponsors, details };
}

/**
 * Reloads every Academics reference table in one transaction. The tables must
 * exist already (`npm run db:migrate`). Returns each table's row count after
 * the load.
 */
export async function loadAcademics(db: Db, options: LoadOptions = DEFAULT_SOURCES): Promise<TableCount[]> {
  const src = await readSources(options);

  return db.transaction(async (tx) => {
    // Plain deletes inside the transaction, so pages reading during a load
    // keep seeing the old rows until it commits.
    for (const table of REPLACED_TABLES) await tx.query(`delete from ${table}`);

    // Professors are upserted by slug. Anyone no longer listed is dropped,
    // unless a review names them.
    const professorCols: Columns = { slug: 'text', name: 'text' };
    await insertRows(tx, 'academics_professors', professorCols, src.professors, upsertClause('slug', professorCols));
    await tx.query(
      `delete from academics_professors p
       where p.slug not in (select jsonb_array_elements_text($1::jsonb))
         and not exists (select 1 from academics_course_reviews r where r.professor_id = p.id)`,
      [JSON.stringify(src.professors.map((p) => p.slug))],
    );

    // Every course in courses.csv, with the catalog summary on top for the
    // courses the app lists (a few of those only exist in MyGSB).
    const courses = new Map<string, Record<string, unknown>>();
    for (const r of src.courses) {
      courses.set(r.code, {
        code: r.code, slug: r.slug, subject: r.subject, number: text(r.number), title: r.title,
        description: text(r.description), area: text(r.area), units_min: int(r.units_min), units_max: int(r.units_max),
        grading_basis: text(r.grading), career: text(r.career), career_level: text(r.level),
        terms_offered: r.terms_offered ? r.terms_offered.split(';').map((t) => t.trim()).filter(Boolean) : [],
        in_catalog: false, offered_2026_27: [], instructors_2026_27: [],
      });
    }
    for (const d of src.details) {
      const base = courses.get(d.code) ?? { number: d.code.split(' ').slice(1).join(' ') || null, terms_offered: [] };
      courses.set(d.code, {
        ...base,
        code: d.code, slug: d.slug, subject: d.subject, title: d.title, area: d.area,
        description: d.description, grading_basis: d.grading_basis, in_catalog: true,
        category: d.category, requirement_group: d.group, core_level: d.level, units: d.units,
        offered_2026_27: d.offered_2026_27, instructors_2026_27: d.instructors_2026_27,
        rating_content: d.rating.content, rating_teaching: d.rating.teaching, rating_learning: d.rating.learning,
      });
    }
    const courseCols: Columns = {
      code: 'text', slug: 'text', subject: 'text', number: 'text', title: 'text', description: 'text', area: 'text',
      units_min: 'smallint', units_max: 'smallint', grading_basis: 'text', career: 'text', career_level: 'text',
      terms_offered: 'text[]', in_catalog: 'boolean', category: 'text', requirement_group: 'text', core_level: 'text',
      units: 'smallint', offered_2026_27: 'text[]', instructors_2026_27: 'text[]',
      rating_content: 'double precision', rating_teaching: 'double precision', rating_learning: 'double precision',
    };
    const courseRows = [...courses.values()];
    const codes = JSON.stringify(courseRows.map((c) => c.code));

    // A course that left the sources gives up its slug before the upsert, in
    // case a new course now uses it.
    await tx.query(
      `update academics_courses set slug = slug || '--retired-' || id
       where code not in (select jsonb_array_elements_text($1::jsonb)) and slug not like '%--retired-%'`,
      [codes],
    );
    await insertRows(
      tx, 'academics_courses', courseCols, courseRows,
      upsertClause('code', courseCols, ['active = true', 'updated_at = now()']),
    );
    // A course no longer in the sources is deleted when nobody reviewed it or
    // left a tip. Otherwise it keeps its id and is hidden.
    await tx.query(
      `delete from academics_courses c
       where c.code not in (select jsonb_array_elements_text($1::jsonb))
         and not exists (select 1 from academics_course_reviews r where r.course_id = c.id)
         and not exists (select 1 from academics_bidding_tips t where t.course_id = c.id)`,
      [codes],
    );
    await tx.query(
      `update academics_courses set active = false, in_catalog = false, updated_at = now()
       where code not in (select jsonb_array_elements_text($1::jsonb)) and active`,
      [codes],
    );

    const courseIds = await idMap(tx, 'academics_courses', 'code');
    const professorIds = await idMap(tx, 'academics_professors', 'slug');
    const professorId = (slug: string, source: string) => {
      const id = professorIds.get(slug);
      if (id === undefined) throw new Error(`${source}: professor ${slug} is not in professors.csv`);
      return id;
    };

    let courseId = courseIdFor(courseIds, 'course_professors.csv');
    await insertRows(tx, 'academics_course_professors', { course_id: 'integer', professor_id: 'integer', term: 'text' },
      src.courseProfessors.map((r) => ({
        course_id: courseId(r.course_code), professor_id: professorId(r.professor_slug, 'course_professors.csv'), term: r.term,
      })));

    courseId = courseIdFor(courseIds, 'sections.csv');
    await insertRows(tx, 'academics_sections', {
      course_id: 'integer', term: 'text', section: 'text', component: 'text', instructors: 'text', days: 'text',
      start_time: 'text', end_time: 'text', location: 'text', start_date: 'date', end_date: 'date', units: 'text',
      enrolled: 'integer', capacity: 'integer', waitlist: 'integer', enroll_status: 'text', open_to: 'text',
      format: 'text', grading_breakdown: 'text', pass_fail: 'text', exams: 'text', projects: 'text',
      attendance: 'text', capacity_note: 'text', cross_listed: 'text', csi_certificate: 'boolean', notes: 'text',
    }, src.sections.map((r) => ({
      ...r, course_id: courseId(r.course_code), start_date: isoDate(r.start_date), end_date: isoDate(r.end_date),
      enrolled: int(r.enrolled), capacity: int(r.capacity), waitlist: int(r.waitlist),
      csi_certificate: r.csi_certificate.trim() !== '',
    })));

    courseId = courseIdFor(courseIds, 'courses.json');
    await insertRows(tx, 'academics_course_properties', {
      course_id: 'integer', exam: 'text', final_exam: 'boolean', midterm: 'boolean', projects: 'text',
      group_project: 'boolean', format: 'text', grading_breakdown: 'text', participation_pct: 'smallint',
      attendance_mandatory: 'boolean', pass_fail: 'text', open_to: 'text', csi_certificate: 'boolean',
    }, src.details.filter((d) => d.official).map((d) => ({ ...d.official, course_id: courseId(d.code) })));

    await insertRows(tx, 'academics_comment_signals', {
      course_id: 'integer', signal_id: 'text', position: 'smallint', label: 'text',
      mentions: 'integer', negations: 'integer', share: 'double precision',
    }, src.details.flatMap((d) => d.signals.map((s, position) => ({
      course_id: courseId(d.code), signal_id: s.id, position, label: s.label,
      mentions: s.mentions, negations: s.negations, share: s.share,
    }))));

    // AI-written rows go in only if every string is plain prose and the shape
    // is right (SA-40). A flagged row is left out, so the course shows no AI
    // panel, and the load says why.
    await insertRows(tx, 'academics_comment_insights', { course_id: 'integer', insights: 'jsonb' },
      src.details.filter((d) => d.insights && Object.keys(d.insights).length)
        .flatMap((d) => acceptAiRow(d.code, 'insights', cleanInsights(d.insights), options.onRejected))
        .map(({ code, value }) => ({ course_id: courseId(code), insights: value })));

    await insertRows(tx, 'academics_syllabus_facts', { course_id: 'integer', facts: 'jsonb' },
      src.details.filter((d) => d.syllabus && Object.keys(d.syllabus).length)
        .flatMap((d) => acceptAiRow(d.code, 'syllabus', cleanSyllabus(d.syllabus), options.onRejected))
        .map(({ code, value }) => ({ course_id: courseId(code), facts: value })));

    await insertRows(tx, 'academics_comment_stats', {
      course_id: 'integer', comment_count: 'integer', respondent_background: 'jsonb', career_relevance: 'jsonb',
    }, src.details.filter((d) => d.comment_count > 0).map((d) => ({
      course_id: courseId(d.code), comment_count: d.comment_count,
      respondent_background: d.respondent_background, career_relevance: d.career_relevance,
    })));

    // Rows go in in the JSON's order, so the queries can keep that order by sorting on id.
    await insertRows(tx, 'academics_evaluations', {
      course_id: 'integer', instructor: 'text', term: 'text', term_sort: 'integer', comment_count: 'integer',
      content_avg: 'double precision', teaching_avg: 'double precision', learning_avg: 'double precision',
      content_pct: 'double precision[]', teaching_pct: 'double precision[]', learning_pct: 'double precision[]',
    }, src.details.flatMap((d) => d.evaluations.map((e) => ({
      course_id: courseId(d.code), instructor: e.instructor, term: e.term, term_sort: termSort(e.term),
      comment_count: e.comments, content_avg: e.content, teaching_avg: e.teaching, learning_avg: e.learning,
      content_pct: e.dist.content, teaching_pct: e.dist.teaching, learning_pct: e.dist.learning,
    }))));

    await insertRows(tx, 'academics_elective_rounds', {
      course_id: 'integer', registration_round: 'text', quarter: 'text', section: 'text',
      primary_instructor: 'text', rounds_closed: 'text',
    }, src.details.flatMap((d) => d.rounds.map((r) => ({
      course_id: courseId(d.code), registration_round: r.round, quarter: r.quarter, section: r.section,
      primary_instructor: r.instructor, rounds_closed: r.closed,
    }))));

    await insertRows(tx, 'academics_section_history', {
      course_id: 'integer', academic_year: 'text', quarter: 'text', section: 'text',
      instructors: 'text', section_eval_rating: 'double precision',
    }, src.details.flatMap((d) => d.history.map((h) => ({
      course_id: courseId(d.code), academic_year: h.year, quarter: h.quarter, section: h.section,
      instructors: h.instructors, section_eval_rating: h.rating,
    }))));

    await insertRows(tx, 'academics_gsbgen390_sponsors', {
      term: 'text', professor_slug: 'text', name: 'text', professor_id: 'integer',
    }, src.sponsors.map((r) => ({ ...r, professor_id: professorIds.get(r.professor_slug) ?? null })));

    // Count what landed and record the load.
    const counts: TableCount[] = [];
    for (const [table, source] of Object.entries(TABLE_SOURCES)) {
      const [{ n }] = await tx.query<{ n: number }>(`select count(*)::int as n from ${table}`);
      counts.push({ table, source, rows: n });
    }
    await insertRows(tx, 'academics_data_loads', { table_name: 'text', source: 'text', row_count: 'integer' },
      counts.map((c) => ({ table_name: c.table, source: c.source, row_count: c.rows })));
    return counts;
  });
}
