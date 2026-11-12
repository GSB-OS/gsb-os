// Across-the-street (ATS) courses: types plus the pure catalog logic (search,
// filters, sort). No imports, so `node --test` can run it directly.
// Data comes from scripts/academics/build_ats_data.py.

export type AtsQuarter = "Autumn" | "Winter" | "Spring";

export interface AtsCourseSummary {
  code: string;
  slug: string;
  title: string;
  subject: string;
  units: string;
  /** Quarters GSB students took it in 2024-25. */
  quarters: AtsQuarter[];
  gsb_students: number;
  /** False for courses numbered under 100, which don't count toward the MBA. */
  counts_toward_degree: boolean;
  /** Carta average rating across all terms, 1-5. */
  rating: number | null;
  num_ratings: number;
  /** Carta average hours a week. */
  hours: number | null;
  review_count: number;
}

export interface AtsTerm {
  term: string;
  rating: number | null;
  n: number;
  professors: { name: string; rating: number; n: number }[];
}

export interface AtsCourseDetail extends AtsCourseSummary {
  latest_term: string | null;
  latest_rating: number | null;
  latest_professors: string[];
  /** Newest first. */
  terms: AtsTerm[];
  /** The most recent reviews, newest term first, at most 100. */
  reviews: { term: string; text: string }[];
  /** Cross-listed codes that share this course's Carta page. */
  shares_carta_with: { code: string; slug: string }[];
}

export interface AtsStats {
  courses: number;
  enrollments: number;
  with_ratings: number;
  reviews: number;
  median_hours: number;
}

export interface AtsIndex {
  stats: AtsStats;
  courses: AtsCourseSummary[];
}

export type AtsSortKey = "students" | "rating" | "hours" | "code";

export interface AtsFilters {
  query: string;
  subject: string; // "All" or a subject code such as "CS"
  quarter: AtsQuarter | "Any";
  hasRatings: boolean;
  light: boolean;
  countsOnly: boolean;
  sort: AtsSortKey;
}

export const ATS_DEFAULT_FILTERS: AtsFilters = {
  query: "",
  subject: "All",
  quarter: "Any",
  hasRatings: false,
  light: false,
  countsOnly: false,
  sort: "students",
};

/** Courses under this many hours a week count as light. */
export const LIGHT_HOURS = 6;

/** The 2024-25 calendar year for each quarter: "Autumn" -> "Autumn 2024". */
export function quarterLabel(q: AtsQuarter): string {
  return `${q} ${q === "Autumn" ? 2024 : 2025}`;
}

function matchesQuery(c: AtsCourseSummary, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [c.code, c.title, c.subject].join(" ").toLowerCase();
  // "cs106a" and "cs 106a" both match "CS 106A".
  return hay.includes(needle) || hay.replace(/\s+/g, "").includes(needle.replace(/\s+/g, ""));
}

export function filterAts(courses: AtsCourseSummary[], f: AtsFilters): AtsCourseSummary[] {
  const out = courses.filter((c) => {
    if (!matchesQuery(c, f.query)) return false;
    if (f.subject !== "All" && c.subject !== f.subject) return false;
    if (f.quarter !== "Any" && !c.quarters.includes(f.quarter)) return false;
    if (f.hasRatings && c.rating === null) return false;
    if (f.light && (c.hours === null || c.hours >= LIGHT_HOURS)) return false;
    if (f.countsOnly && !c.counts_toward_degree) return false;
    return true;
  });
  return sortAts(out, f.sort);
}

const byCode = (a: AtsCourseSummary, b: AtsCourseSummary) => a.code.localeCompare(b.code, "en", { numeric: true });

/** Puts nulls last, then sorts the rest with `cmp`, ties by code. */
function nullsLast<T>(get: (c: AtsCourseSummary) => T | null, cmp: (a: T, b: T) => number) {
  return (a: AtsCourseSummary, b: AtsCourseSummary) => {
    const x = get(a);
    const y = get(b);
    if (x === null && y === null) return byCode(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    return cmp(x, y) || byCode(a, b);
  };
}

export function sortAts(courses: AtsCourseSummary[], key: AtsSortKey): AtsCourseSummary[] {
  const copy = [...courses];
  if (key === "code") return copy.sort(byCode);
  if (key === "students") return copy.sort((a, b) => b.gsb_students - a.gsb_students || byCode(a, b));
  if (key === "hours") return copy.sort(nullsLast((c) => c.hours, (x, y) => x - y));
  return copy.sort(nullsLast(atsRankScore, (x, y) => y - x));
}

const PRIOR_RATING = 4.5; // about the average ATS course on Carta
const PRIOR_WEIGHT = 20; // as if 20 typical ratings were added

/**
 * Rating used for ranking: a Bayesian average weighted by the number of Carta
 * ratings, so a 5.0 from 3 students doesn't outrank a 4.9 from 300.
 */
export function atsRankScore(c: Pick<AtsCourseSummary, "rating" | "num_ratings">): number | null {
  if (c.rating === null) return null;
  const n = Math.max(1, c.num_ratings);
  return (c.rating * n + PRIOR_RATING * PRIOR_WEIGHT) / (n + PRIOR_WEIGHT);
}

/** Subjects with their course counts, A to Z, for the department filter. */
export function subjectCounts(courses: AtsCourseSummary[]): { subject: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const c of courses) counts.set(c.subject, (counts.get(c.subject) ?? 0) + 1);
  return [...counts].map(([subject, count]) => ({ subject, count })).sort((a, b) => a.subject.localeCompare(b.subject));
}

/** Reviews shown at first and added by each "Show more". */
export const REVIEWS_STEP = 30;

/** How many reviews to show after one more "Show more", capped at what the page has. */
export function nextReviewCount(shown: number, available: number): number {
  return Math.min(available, shown + REVIEWS_STEP);
}

/** "1 student" / "12 students" style plurals. */
export function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? word : `${word}s`}`;
}

export const EXPLORE_COURSES_URL = (code: string) => `https://explorecourses.stanford.edu/search?q=${encodeURIComponent(code)}`;
export const CARTA_URL = "https://carta.stanford.edu";
