// GSBGEN 390 (independent study): deadlines, the sponsor search and the
// professor link. No imports, so `node --test` can run it directly.
// Rules and dates come from docs/modules/academics-gsbgen-390.md. Check them
// against MyGSB each year.

export type Quarter390 = "Autumn" | "Winter" | "Spring";
export const QUARTERS_390: Quarter390[] = ["Autumn", "Winter", "Spring"];

/** Quarter names with their calendar year, for 2026-27. */
export const QUARTER_LABEL: Record<Quarter390, string> = {
  Autumn: "Autumn 2026",
  Winter: "Winter 2027",
  Spring: "Spring 2027",
};

export interface Sponsor {
  slug: string;
  name: string;
  quarters: Quarter390[];
}

export interface SponsorData {
  year: string;
  source: string;
  counts: Record<Quarter390, number>;
  sponsors: Sponsor[];
}

export interface Deadline {
  quarter: Quarter390;
  /** Display text in the site's date format (Pacific time). */
  when: string;
  /** The same moment with its Pacific offset, for comparing against now. */
  iso: string;
}

export const DEADLINES: Deadline[] = [
  { quarter: "Autumn", when: "Thu, Sep 24 · 4:00 pm", iso: "2026-09-24T16:00:00-07:00" },
  { quarter: "Winter", when: "Wed, Jan 6 · 4:00 pm", iso: "2027-01-06T16:00:00-08:00" },
  { quarter: "Spring", when: "Mon, Apr 5 · 9:00 am", iso: "2027-04-05T09:00:00-07:00" },
];

/** Index of the first deadline still ahead of `now`, or -1 when all have passed. */
export function nextDeadlineIndex(deadlines: Deadline[], now: number): number {
  return deadlines.findIndex((d) => Date.parse(d.iso) > now);
}

export function professorPath(slug: string): string {
  return `/academics/professors/${slug}`;
}

/**
 * Where a sponsor's name links to: their professor page, or null when there is
 * no page for that slug (a few sponsors never appear in the course listings or
 * evaluations the professor pages are built from).
 */
export function professorHref(slug: string, professorSlugs: ReadonlySet<string>): string | null {
  return professorSlugs.has(slug) ? professorPath(slug) : null;
}

/** Lowercase, without accents or punctuation, so "oreilly" finds "O'Reilly". */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sponsors whose name contains every word of the query, listed in the given quarter. */
export function filterSponsors(sponsors: Sponsor[], query: string, quarter: Quarter390 | "All"): Sponsor[] {
  const words = normalizeName(query).split(" ").filter(Boolean);
  return sponsors.filter((s) => {
    if (quarter !== "All" && !s.quarters.includes(quarter)) return false;
    const name = normalizeName(s.name);
    return words.every((w) => name.includes(w));
  });
}

export function professorCount(n: number): string {
  return n === 1 ? "1 professor" : `${n} professors`;
}
