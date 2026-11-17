// Pure professor logic for the JSON shapes, name matching, directory search,
// filters and sort. It imports only types and filters.ts, so `node --test` can run it.
import { rankScore } from "./filters.ts";
import type { Quarter, Ratings } from "./types.ts";

// Shapes of the JSON written by scripts/academics/build_professors.py.

export interface CourseRef {
  code: string;
  title: string;
  /** Slug of the course page, or null when the catalog has no page for it (PhD courses, for example). */
  slug: string | null;
}

export interface ProfessorSummary {
  slug: string;
  name: string;
  sort_name: string;
  /** False when the evaluations give only "S Catz" and no full name matched. */
  full_name_known: boolean;
  /** Every spelling of the name in the data ("J Kepler", "John Kepler"), for linking. */
  aliases: string[];
  courses_2026_27: (CourseRef & { quarters: Quarter[] })[];
  quarters_2026_27: Quarter[];
  rating: Ratings;
  eval_terms: number;
  eval_courses: number;
  comment_count: number;
  sponsor_390: Quarter[];
  past_courses: CourseRef[];
}

export interface ProfessorEvaluation extends CourseRef {
  term: string;
  comments: number;
  content: number | null;
  teaching: number | null;
  learning: number | null;
  dist: Record<"content" | "teaching" | "learning", number[]>;
}

export interface ProfessorDetail extends ProfessorSummary {
  teaching_2026_27: (CourseRef & { quarters: Quarter[]; terms: string[] })[];
  sponsor_390_terms: string[];
  evaluations: ProfessorEvaluation[];
  history_2024_26: (CourseRef & { terms: string[] })[];
}

export const QUARTERS: Quarter[] = ["Autumn", "Winter", "Spring", "Summer"];

/** "Winter" -> "Winter 2027": the 2026-27 year starts in Autumn 2026. */
export function quarterLabel(q: Quarter): string {
  return `${q} ${q === "Autumn" ? 2026 : 2027}`;
}

// Letters NFKD can't split into a base letter plus an accent. Same table as build_professors.py.
const SPECIAL: Record<string, string> = { ø: "o", Ø: "O", æ: "ae", Æ: "AE", ß: "ss", ł: "l", Ł: "L", đ: "d", Đ: "D" };

/** "Jesper Sørensen" -> "jesper sorensen": no accents, no punctuation, single spaces. */
export function normalizeName(name: string): string {
  return name
    .replace(/[øØæÆßłŁđĐ]/g, (ch) => SPECIAL[ch])
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Map of normalized name spellings to professor slugs. */
export function buildNameIndex(profs: Pick<ProfessorSummary, "slug" | "aliases">[]): Record<string, string> {
  const index: Record<string, string> = {};
  for (const p of profs) for (const a of p.aliases) index[normalizeName(a)] = p.slug;
  return index;
}

/** Slug of the professor page for a name as it appears in the data, or null when there is none. */
export function professorSlugFor(index: Record<string, string>, name: string): string | null {
  return index[normalizeName(name)] ?? null;
}

export type ProfessorSort = "name" | "teaching";

export interface ProfessorFilters {
  query: string;
  /** "All" includes professors known only from past evaluations. "Any" means teaching in some 2026-27 quarter. */
  quarter: Quarter | "Any" | "All";
  rated: boolean;
  sponsors390: boolean;
  sort: ProfessorSort;
}

export const DEFAULT_PROFESSOR_FILTERS: ProfessorFilters = {
  query: "",
  quarter: "All",
  rated: false,
  sponsors390: false,
  sort: "name",
};

function matchesQuery(p: ProfessorSummary, q: string): boolean {
  const needle = normalizeName(q);
  if (!needle) return true;
  const courses = [...p.courses_2026_27, ...p.past_courses];
  const hay = normalizeName([p.name, ...p.aliases, ...courses.flatMap((c) => [c.code, c.title])].join(" | "));
  // "stramgt353" matches "STRAMGT 353" too.
  return hay.includes(needle) || hay.replace(/ /g, "").includes(needle.replace(/ /g, ""));
}

export function filterProfessors(profs: ProfessorSummary[], f: ProfessorFilters): ProfessorSummary[] {
  const out = profs.filter((p) => {
    if (!matchesQuery(p, f.query)) return false;
    if (f.quarter === "Any" && p.quarters_2026_27.length === 0) return false;
    if (f.quarter !== "Any" && f.quarter !== "All" && !p.quarters_2026_27.includes(f.quarter)) return false;
    if (f.rated && p.eval_terms === 0) return false;
    if (f.sponsors390 && p.sponsor_390.length === 0) return false;
    return true;
  });
  return sortProfessors(out, f.sort);
}

/**
 * Teaching score used for ranking: the same Bayesian average as rankScore in
 * filters.ts, so a professor with one small evaluation doesn't top the list.
 */
export function teachingRankScore(p: Pick<ProfessorSummary, "rating" | "comment_count">): number | null {
  return rankScore({ rating: { content: null, teaching: p.rating.teaching, learning: null }, comment_count: p.comment_count });
}

export function sortProfessors(profs: ProfessorSummary[], key: ProfessorSort): ProfessorSummary[] {
  const byName = (a: ProfessorSummary, b: ProfessorSummary) => a.sort_name.localeCompare(b.sort_name, "en");
  const copy = [...profs];
  if (key === "name") return copy.sort(byName);
  // Rated professors come first, best first, and the rest follow by name.
  return copy.sort((a, b) => {
    const ra = teachingRankScore(a);
    const rb = teachingRankScore(b);
    if (ra === null && rb === null) return byName(a, b);
    if (ra === null) return 1;
    if (rb === null) return -1;
    return rb - ra || b.comment_count - a.comment_count || byName(a, b);
  });
}

/** Weighted average of per-term distributions, weighted by written comments as on the course page. */
export function pooledDistribution(evals: Pick<ProfessorEvaluation, "comments" | "dist">[], key: keyof ProfessorEvaluation["dist"]): number[] {
  if (evals.length === 0) return [0, 0, 0, 0, 0];
  const w = evals.map((e) => Math.max(1, e.comments));
  const total = w.reduce((a, b) => a + b, 0);
  return [0, 1, 2, 3, 4].map((i) => Math.round(evals.reduce((s, e, j) => s + (e.dist[key][i] ?? 0) * w[j], 0) / total));
}

/** "a", "a and b", "a, b, and c" (serial comma, per the writing guide). */
export function listWords(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  if (xs.length === 2) return `${xs[0]} and ${xs[1]}`;
  return `${xs.slice(0, -1).join(", ")}, and ${xs[xs.length - 1]}`;
}

/** "1 term", "3 terms". */
export function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
}
