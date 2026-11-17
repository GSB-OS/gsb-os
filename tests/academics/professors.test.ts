import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PROFESSOR_FILTERS, buildNameIndex, filterProfessors, listWords, normalizeName, plural,
  pooledDistribution, professorSlugFor, quarterLabel, sortProfessors, teachingRankScore,
  type ProfessorFilters, type ProfessorSummary,
} from "../../lib/academics/professors.ts";

function prof(over: Partial<ProfessorSummary>): ProfessorSummary {
  return {
    slug: "test", name: "Test Person", sort_name: "person test person", full_name_known: true, aliases: ["Test Person"],
    courses_2026_27: [], quarters_2026_27: [], rating: { content: null, teaching: null, learning: null },
    eval_terms: 0, eval_courses: 0, comment_count: 0, sponsor_390: [], past_courses: [],
    ...over,
  };
}

const kepler = prof({
  slug: "john-kepler", name: "John Kepler", sort_name: "kepler john kepler", aliases: ["J Kepler", "John Kepler"],
  courses_2026_27: [{ code: "ACCT 212", title: "Strategic Performance Management", slug: "acct-212", quarters: ["Spring"] }],
  quarters_2026_27: ["Spring"], rating: { content: 4, teaching: 4.5, learning: 3.7 }, eval_terms: 2, eval_courses: 1,
  comment_count: 129, sponsor_390: ["Autumn", "Winter", "Spring"],
});
const sorensen = prof({
  slug: "jesper-sorensen", name: "Jesper Sorensen", sort_name: "sorensen jesper sorensen", aliases: ["J Sørensen", "Jesper Sorensen"],
  courses_2026_27: [{ code: "STRAMGT 202", title: "Strategic Leadership", slug: "stramgt-202", quarters: ["Winter"] }],
  quarters_2026_27: ["Winter"], rating: { content: 4.3, teaching: 4.7, learning: 4 }, eval_terms: 1, eval_courses: 1, comment_count: 33,
});
const catz = prof({
  slug: "s-catz", name: "S Catz", sort_name: "catz s catz", full_name_known: false, aliases: ["S Catz"],
  rating: { content: 4.6, teaching: 5, learning: 4.3 }, eval_terms: 1, eval_courses: 1, comment_count: 1,
  past_courses: [{ code: "ACCT 332", title: "Mergers and Acquisitions", slug: "acct-332" }],
});
const newbie = prof({
  slug: "ada-aka", name: "Ada Aka", sort_name: "aka ada aka", aliases: ["Ada Aka"],
  courses_2026_27: [{ code: "MKTG 620", title: "PhD Marketing", slug: null, quarters: ["Autumn"] }], quarters_2026_27: ["Autumn"],
});
const all = [kepler, sorensen, catz, newbie];
const slugs = (f: Partial<ProfessorFilters>) => filterProfessors(all, { ...DEFAULT_PROFESSOR_FILTERS, ...f }).map((p) => p.slug);

test("normalizeName drops accents, case and punctuation", () => {
  assert.equal(normalizeName("Jesper Sørensen"), "jesper sorensen");
  assert.equal(normalizeName("  José-Luis  O'Neil "), "jose luis o neil");
  assert.equal(normalizeName("Ed deHaan"), "ed dehaan");
});

test("professorSlugFor matches evaluation names and full names", () => {
  const index = buildNameIndex(all);
  assert.equal(professorSlugFor(index, "J Kepler"), "john-kepler");
  assert.equal(professorSlugFor(index, "John Kepler"), "john-kepler");
  assert.equal(professorSlugFor(index, "J Sorensen"), "jesper-sorensen");
  assert.equal(professorSlugFor(index, "s catz"), "s-catz");
  assert.equal(professorSlugFor(index, "Someone Else"), null);
});

test("search matches name, course code with or without the space, and course title", () => {
  assert.deepEqual(slugs({ query: "kepler" }), ["john-kepler"]);
  assert.deepEqual(slugs({ query: "acct212" }), ["john-kepler"]);
  assert.deepEqual(slugs({ query: "mergers" }), ["s-catz"]);
  assert.deepEqual(slugs({ query: "sørensen" }), ["jesper-sorensen"]);
});

test("quarter filter: all, any 2026-27 quarter, one quarter", () => {
  assert.equal(slugs({}).length, 4);
  assert.deepEqual(slugs({ quarter: "Any" }), ["ada-aka", "john-kepler", "jesper-sorensen"]);
  assert.deepEqual(slugs({ quarter: "Winter" }), ["jesper-sorensen"]);
  assert.deepEqual(slugs({ quarter: "Summer" }), []);
});

test("evaluations and GSBGEN 390 filters", () => {
  assert.deepEqual(slugs({ rated: true }).sort(), ["jesper-sorensen", "john-kepler", "s-catz"]);
  assert.deepEqual(slugs({ sponsors390: true }), ["john-kepler"]);
});

test("name sort uses the surname", () => {
  assert.deepEqual(sortProfessors(all, "name").map((p) => p.slug), ["ada-aka", "s-catz", "john-kepler", "jesper-sorensen"]);
});

test("teaching sort is Bayesian: a single small 5.0 evaluation doesn't top the list", () => {
  assert.deepEqual(sortProfessors(all, "teaching").map((p) => p.slug), ["jesper-sorensen", "john-kepler", "s-catz", "ada-aka"]);
  assert.equal(teachingRankScore(newbie), null);
  const s = teachingRankScore(catz);
  assert.ok(s !== null && s < 4.5 && s > 4.3);
});

test("pooledDistribution weights terms by written comments", () => {
  const evals = [
    { comments: 30, dist: { content: [0, 0, 0, 0, 100], teaching: [0, 0, 0, 0, 100], learning: [0, 0, 0, 0, 100] } },
    { comments: 10, dist: { content: [100, 0, 0, 0, 0], teaching: [100, 0, 0, 0, 0], learning: [100, 0, 0, 0, 0] } },
  ];
  assert.deepEqual(pooledDistribution(evals, "teaching"), [25, 0, 0, 0, 75]);
  assert.deepEqual(pooledDistribution([], "teaching"), [0, 0, 0, 0, 0]);
});

test("labels: quarters, lists and plurals", () => {
  assert.equal(quarterLabel("Autumn"), "Autumn 2026");
  assert.equal(quarterLabel("Winter"), "Winter 2027");
  assert.equal(listWords(["Autumn 2026"]), "Autumn 2026");
  assert.equal(listWords(["Autumn 2026", "Winter 2027"]), "Autumn 2026 and Winter 2027");
  assert.equal(listWords(["A", "B", "C"]), "A, B, and C");
  assert.equal(plural(1, "term"), "1 term");
  assert.equal(plural(1200, "comment"), "1,200 comments");
});
