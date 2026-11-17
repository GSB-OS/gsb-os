// Readers for the committed Academics JSON in prototype/data/academics/, used by
// the pages that don't read Postgres: GSBGEN 390, across the street, the
// academic calendar and professors. The build scripts in scripts/academics/
// write these files. They hold aggregates only, never comment or review text,
// and every page that reads them calls requireUser() first.
//
// Each loader is wrapped in React cache(), so a request reads a file once.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cache } from 'react';
import type { AtsCourseDetail, AtsIndex } from './ats.ts';
import type { AcademicCalendar } from './calendar.ts';
import type { SponsorData } from './gsbgen390.ts';
import { buildNameIndex, type ProfessorDetail, type ProfessorSummary } from './professors.ts';

// A literal path under process.cwd(), so next build can trace the files.
const DIR = path.join(process.cwd(), 'prototype', 'data', 'academics');

const SLUG = /^[a-z0-9-]+$/;

async function readJson<T>(...parts: string[]): Promise<T> {
  return JSON.parse(await readFile(path.join(DIR, ...parts), 'utf8'));
}

/** One file per slug, or null for an unknown or malformed slug. */
async function readBySlug<T>(folder: string, slug: string): Promise<T | null> {
  if (!SLUG.test(slug)) return null;
  try {
    return await readJson<T>(folder, `${slug}.json`);
  } catch {
    return null;
  }
}

/** GSBGEN 390 sponsors by quarter (scripts/academics/build_gsbgen390.py). */
export const getGsbgen390Sponsors = cache(() => readJson<SponsorData>('gsbgen390-sponsors.json'));

/** The 2026-27 academic calendar (scripts/academics/build_calendar_data.py). */
export const getAcademicCalendar = cache(() => readJson<AcademicCalendar>('calendar.json'));

/** Across-the-street catalog and stats (scripts/academics/build_ats_data.py). */
export const getAtsIndex = cache(() => readJson<AtsIndex>('ats-courses.json'));

/** One across-the-street course, or null. */
export const getAtsCourse = cache((slug: string) => readBySlug<AtsCourseDetail>('ats', slug));

/** Every professor (scripts/academics/build_professors.py). */
export const getProfessors = cache(() => readJson<ProfessorSummary[]>('professors.json'));

/** One professor, or null. */
export const getProfessor = cache((slug: string) => readBySlug<ProfessorDetail>('professors', slug));

/** Normalized name spelling to professor slug, for linking names on course pages. */
export const getProfessorNameIndex = cache(async () => buildNameIndex(await getProfessors()));

/** Slugs that have a professor page, for linking GSBGEN 390 sponsors. */
export const getProfessorSlugs = cache(async () => (await getProfessors()).map((p) => p.slug));
