// Academics course data, read from Postgres. `npm run academics:load` fills the
// tables from the committed JSON in prototype/data/academics/ and the public
// CSVs in data/academics/ (see lib/academics/load.ts). They hold course-level
// aggregates only, never comment text. Pages that read them are behind the
// Stanford login.
//
// Both functions return exactly what the JSON files held, so the pages didn't
// change when the data moved. The course planner still reads planner.json
// (lib/academics/planner-data.ts).

import { cache } from 'react';
import { getDb } from '../db/db.ts';
import { catalogLoaded, selectCourse, selectCourses } from './queries.ts';
import type { CourseDetail, CourseSummary } from './types.ts';

/**
 * The Academics tables are missing or empty in this database. Pages catch it
 * and say how to load the data, instead of showing an empty catalog or a 404.
 */
export class AcademicsDataMissingError extends Error {
  constructor() {
    super('The Academics course data is not loaded. Run npm run db:migrate, then npm run academics:load.');
    this.name = 'AcademicsDataMissingError';
  }
}

export function isAcademicsDataMissing(e: unknown): e is AcademicsDataMissingError {
  return e instanceof AcademicsDataMissingError;
}

/** Postgres error code for a missing table, so the Academics migration hasn't run here. */
const UNDEFINED_TABLE = '42P01';

async function fromCatalog<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (e) {
    if ((e as { code?: string }).code === UNDEFINED_TABLE) throw new AcademicsDataMissingError();
    throw e;
  }
}

/** Every course in the catalog, ordered by code. Throws AcademicsDataMissingError before the first load. */
export const getCourses = cache(async (): Promise<CourseSummary[]> =>
  fromCatalog(async () => {
    const courses = await selectCourses(await getDb());
    if (courses.length === 0) throw new AcademicsDataMissingError();
    return courses;
  }),
);

/** One course's detail, or null for an unknown slug. Throws AcademicsDataMissingError before the first load. */
export const getCourse = cache(async (slug: string): Promise<CourseDetail | null> => {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  return fromCatalog(async () => {
    const db = await getDb();
    const course = await selectCourse(db, slug);
    if (!course && !(await catalogLoaded(db))) throw new AcademicsDataMissingError();
    return course;
  });
});
