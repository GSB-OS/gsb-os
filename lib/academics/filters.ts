// Pure catalog logic: search, filters, sort and the overall rating.
// No imports besides types, so `node --test` can run it directly.
import type { Category, CourseSummary, Quarter, Ratings } from "./types.ts";

export type SortKey = "rating" | "comments" | "code";

export interface CatalogFilters {
  query: string;
  category: Category | "All";
  quarter: Quarter | "Any";
  noFinal: boolean;
  groupProject: boolean;
  noColdCalling: boolean;
  hasInsights: boolean;
  aiAllowed: boolean;
  startups: boolean;
  sort: SortKey;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  query: "",
  category: "All",
  quarter: "Any",
  noFinal: false,
  groupProject: false,
  noColdCalling: false,
  hasInsights: false,
  aiAllowed: false,
  startups: false,
  sort: "rating",
};

/** Startup and entrepreneurship courses, by title: "Entrepreneurship", "Startup Garage", "New Ventures". */
const STARTUP_TITLE = /\b(entrepreneur|start-?ups?\b|ventures?\b)/i;

export function isStartupCourse(c: Pick<CourseSummary, "title">): boolean {
  return STARTUP_TITLE.test(c.title);
}

/**
 * Starting filters from the URL, so other pages (Home) can link into the
 * catalog: /academics?q=finance, /academics?filter=no-cold-calls,
 * /academics?filter=startups. Unknown values are ignored.
 */
export const FILTER_PARAMS = { "no-cold-calls": "noColdCalling", startups: "startups" } as const;
export type FilterParam = keyof typeof FILTER_PARAMS;

type Params = Record<string, string | string[] | undefined>;

export function filtersFromParams(params: Params): CatalogFilters {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const all = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
  const f: CatalogFilters = { ...DEFAULT_FILTERS };
  const q = first(params.q);
  if (typeof q === "string") f.query = q.slice(0, 100);
  for (const name of all(params.filter)) {
    if (Object.hasOwn(FILTER_PARAMS, name)) f[FILTER_PARAMS[name as FilterParam]] = true;
  }
  return f;
}

/** Mean of the three evaluation dimensions, or null when there are no evaluations. */
export function overallRating(r: Ratings): number | null {
  const xs = [r.content, r.teaching, r.learning].filter((x): x is number => x !== null);
  if (xs.length === 0) return null;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
}

function matchesQuery(c: CourseSummary, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [c.code, c.title, c.group ?? "", c.area ?? "", ...c.instructors_2026_27].join(" ").toLowerCase();
  // "STRAMGT353" and "stramgt 353" both match "STRAMGT 353".
  return hay.includes(needle) || hay.replace(/\s+/g, "").includes(needle.replace(/\s+/g, ""));
}

export function filterCourses(courses: CourseSummary[], f: CatalogFilters): CourseSummary[] {
  const out = courses.filter((c) => {
    if (!matchesQuery(c, f.query)) return false;
    if (f.category !== "All" && c.category !== f.category) return false;
    if (f.quarter !== "Any" && !c.offered_2026_27.includes(f.quarter)) return false;
    if (f.noFinal && c.official?.final_exam !== false) return false;
    if (f.groupProject && c.official?.group_project !== true) return false;
    if (f.noColdCalling && c.top_signals.includes("cold_calling")) return false;
    if (f.hasInsights && !c.has_insights) return false;
    if (f.aiAllowed && c.ai_policy !== "allowed") return false;
    if (f.startups && !isStartupCourse(c)) return false;
    return true;
  });
  return sortCourses(out, f.sort);
}

export function sortCourses(courses: CourseSummary[], key: SortKey): CourseSummary[] {
  const copy = [...courses];
  if (key === "code") return copy.sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  if (key === "comments") return copy.sort((a, b) => b.comment_count - a.comment_count || a.code.localeCompare(b.code));
  // Rated courses first, best first; unrated after, by code. The score is pulled
  // toward a typical rating when few students commented, so one 5.0 review
  // doesn't outrank a course with 100 reviews at 4.8.
  return copy.sort((a, b) => {
    const ra = rankScore(a);
    const rb = rankScore(b);
    if (ra === null && rb === null) return a.code.localeCompare(b.code, "en", { numeric: true });
    if (ra === null) return 1;
    if (rb === null) return -1;
    return rb - ra || b.comment_count - a.comment_count;
  });
}

const PRIOR_RATING = 4.3; // roughly the typical GSB elective
const PRIOR_WEIGHT = 10; // as if 10 typical comments were added

/** Rating used for ranking: a Bayesian average weighted by comment count. */
export function rankScore(c: Pick<CourseSummary, "rating" | "comment_count">): number | null {
  const r = overallRating(c.rating);
  if (r === null) return null;
  const n = Math.max(1, c.comment_count);
  return (r * n + PRIOR_RATING * PRIOR_WEIGHT) / (n + PRIOR_WEIGHT);
}

/** Plain-language lottery hint from last year's results. */
export function lotteryHint(c: Pick<CourseSummary, "closed_round_best" | "fills_in_mba2_rounds">): string | null {
  if (c.fills_in_mba2_rounds) return "A section filled before MBA1 bidding";
  if (c.closed_round_best === null) return null;
  // Round 0 is the "must-have" round that runs first.
  if (c.closed_round_best === 0) return "Filled in round 0";
  if (c.closed_round_best === 1) return "Filled in round 1";
  return `Filled by round ${c.closed_round_best}`;
}

/**
 * A syllabus term in the site's format: "Spring 2025-2026" is "Spring 2026" and
 * "Autumn 2025-2026" is "Autumn 2025" (user test, issue #106). Anything else is
 * returned as it is.
 */
export function syllabusTerm(term: string): string {
  const m = /^(Autumn|Winter|Spring|Summer) (\d{4})-(\d{4})$/.exec(term.trim());
  if (!m) return term;
  return `${m[1]} ${m[1] === "Autumn" ? m[2] : m[3]}`;
}

/**
 * Syllabus instructors as full names where the course lists them: "P DeMarzo"
 * becomes "Peter DeMarzo" when one of `fullNames` has that last name and initial.
 */
export function fullInstructorNames(abbreviated: string, fullNames: readonly string[]): string {
  return abbreviated
    .split(/\s*[,;&]\s*|\s+and\s+/)
    .filter(Boolean)
    .map((name) => {
      const parts = name.trim().split(/\s+/);
      const last = parts[parts.length - 1].toLowerCase();
      const initial = parts.length > 1 ? parts[0][0]?.toLowerCase() : undefined;
      const match = fullNames.find((f) => {
        const fp = f.trim().split(/\s+/);
        return fp[fp.length - 1].toLowerCase() === last && (!initial || fp[0][0]?.toLowerCase() === initial);
      });
      return match ?? name.trim();
    })
    .join(", ");
}

/** The total of a syllabus's grading weights, or null unless every component has one. */
export function gradingTotal(grading: readonly { weight_pct: number | null }[]): number | null {
  if (grading.length === 0 || grading.some((g) => g.weight_pct == null)) return null;
  return Math.round(grading.reduce((s, g) => s + (g.weight_pct ?? 0), 0) * 10) / 10;
}

/**
 * A short version of a course description: whole sentences from the start,
 * up to about `max` characters (at least one sentence). Returns the trimmed
 * text unchanged when it is already short.
 */
export function descriptionExcerpt(text: string, max = 320): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return text.trim();
  const sentences = t.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [t];
  let out = "";
  for (const s of sentences) {
    const next = (out + " " + s.trim()).trim();
    if (out && next.length > max) break;
    out = next;
  }
  if (out.length > max * 1.5) out = out.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return out;
}

