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
  sort: "rating",
};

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
