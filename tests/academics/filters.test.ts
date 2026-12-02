import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FILTERS, filterCourses, filtersFromParams, lotteryHint, overallRating, sortCourses, descriptionExcerpt } from "../../lib/academics/filters.ts";
import type { CourseSummary } from "../../lib/academics/types.ts";
import { courseTopics } from "../../lib/academics/topics.ts";

function course(over: Partial<CourseSummary>): CourseSummary {
  const base: Omit<CourseSummary, "topics"> = {
    code: "TEST 100", slug: "test-100", title: "Test", subject: "TEST", area: null, category: "Elective",
    group: null, level: null, units: 3, offered_2026_27: [], instructors_2026_27: [],
    rating: { content: null, teaching: null, learning: null }, eval_terms: 0, comment_count: 0,
    top_signals: [], official: null, closed_round_best: null, fills_in_mba2_rounds: false, has_insights: false,
    has_syllabus: false, ai_policy: null, syllabus_cold_calling: null,
    ...over,
  };
  return { ...base, topics: over.topics ?? courseTopics(base) };
}

const official = (over: Partial<NonNullable<CourseSummary["official"]>>) => ({
  exam: null, final_exam: null, midterm: null, projects: null, group_project: null, format: null,
  grading_breakdown: null, participation_pct: null, attendance_mandatory: false, pass_fail: null,
  open_to: null, csi_certificate: false, ...over,
});

const A = course({ code: "STRAMGT 353", title: "Formation of New Ventures", rating: { content: 4.7, teaching: 4.8, learning: 4.5 },
  comment_count: 100, offered_2026_27: ["Autumn", "Spring"], official: official({ final_exam: false, group_project: true }),
  top_signals: ["cases", "cold_calling"], has_insights: true, instructors_2026_27: ["J Ellis"] });
const B = course({ code: "OIT 274", title: "Data and Decisions - Base", category: "Core", rating: { content: 3.2, teaching: 3.8, learning: 3.1 },
  comment_count: 18, offered_2026_27: ["Winter"], official: official({ final_exam: true, group_project: false }) });
const C = course({ code: "ACCT 210", title: "Financial Accounting", category: "Core" });

test("overallRating averages the available dimensions", () => {
  assert.equal(overallRating({ content: 4, teaching: 5, learning: 3 }), 4);
  assert.equal(overallRating({ content: 4.5, teaching: null, learning: null }), 4.5);
  assert.equal(overallRating({ content: null, teaching: null, learning: null }), null);
});

test("search matches code with or without the space, title and instructor", () => {
  const all = [A, B, C];
  assert.deepEqual(filterCourses(all, { ...DEFAULT_FILTERS, query: "stramgt353" }).map((c) => c.code), ["STRAMGT 353"]);
  assert.deepEqual(filterCourses(all, { ...DEFAULT_FILTERS, query: "accounting" }).map((c) => c.code), ["ACCT 210"]);
  assert.deepEqual(filterCourses(all, { ...DEFAULT_FILTERS, query: "ellis" }).map((c) => c.code), ["STRAMGT 353"]);
});

test("filters: category, quarter, no final, group project, cold calling, insights", () => {
  const all = [A, B, C];
  const codes = (f: Partial<typeof DEFAULT_FILTERS>) => filterCourses(all, { ...DEFAULT_FILTERS, ...f }).map((c) => c.code).sort();
  assert.deepEqual(codes({ category: "Core" }), ["ACCT 210", "OIT 274"]);
  assert.deepEqual(codes({ quarter: "Winter" }), ["OIT 274"]);
  assert.deepEqual(codes({ noFinal: true }), ["STRAMGT 353"]);
  assert.deepEqual(codes({ groupProject: true }), ["STRAMGT 353"]);
  assert.deepEqual(codes({ noColdCalling: true }), ["ACCT 210", "OIT 274"]);
});

test("AI tools allowed uses the syllabus policy", () => {
  const ok = course({ code: "AI 1", ai_policy: "allowed" });
  const no = course({ code: "AI 2", ai_policy: "prohibited" });
  const unknown = course({ code: "AI 3" });
  assert.deepEqual(filterCourses([ok, no, unknown], { ...DEFAULT_FILTERS, aiAllowed: true }).map((c) => c.code), ["AI 1"]);
});

test("no final exam only matches courses officially without one, not unknowns", () => {
  assert.deepEqual(filterCourses([C], { ...DEFAULT_FILTERS, noFinal: true }), []);
});

test("rating sort puts rated courses first, best first; unrated after", () => {
  assert.deepEqual(sortCourses([C, B, A], "rating").map((c) => c.code), ["STRAMGT 353", "OIT 274", "ACCT 210"]);
  assert.deepEqual(sortCourses([A, B, C], "comments").map((c) => c.code), ["STRAMGT 353", "OIT 274", "ACCT 210"]);
  assert.deepEqual(sortCourses([A, C, B], "code").map((c) => c.code), ["ACCT 210", "OIT 274", "STRAMGT 353"]);
});

test("a single 5.0 review ranks below a 4.8 course with many reviews", () => {
  const one = course({ code: "FIN 1", rating: { content: 5, teaching: 5, learning: 5 }, comment_count: 1 });
  const many = course({ code: "FIN 2", rating: { content: 4.8, teaching: 4.8, learning: 4.8 }, comment_count: 100 });
  assert.deepEqual(sortCourses([one, many], "rating").map((c) => c.code), ["FIN 2", "FIN 1"]);
});

test("lottery hint wording", () => {
  assert.equal(lotteryHint({ closed_round_best: null, fills_in_mba2_rounds: false }), null);
  assert.equal(lotteryHint({ closed_round_best: 0, fills_in_mba2_rounds: false }), "Filled in round 0");
  assert.equal(lotteryHint({ closed_round_best: 1, fills_in_mba2_rounds: false }), "Filled in round 1");
  assert.equal(lotteryHint({ closed_round_best: 3, fills_in_mba2_rounds: false }), "Filled by round 3");
  assert.equal(lotteryHint({ closed_round_best: 2, fills_in_mba2_rounds: true }), "A section filled before MBA1 bidding");
});

// User test fixes (issue #106).
import { fullInstructorNames, gradingTotal, syllabusTerm } from "../../lib/academics/filters.ts";

test("syllabusTerm writes a syllabus term the way the rest of the site does", () => {
  assert.equal(syllabusTerm("Spring 2025-2026"), "Spring 2026");
  assert.equal(syllabusTerm("Winter 2026-2027"), "Winter 2027");
  assert.equal(syllabusTerm("Autumn 2025-2026"), "Autumn 2025");
  assert.equal(syllabusTerm("Autumn 2026"), "Autumn 2026");
});

test("fullInstructorNames expands abbreviated names it can match, and keeps the rest", () => {
  assert.equal(fullInstructorNames("P DeMarzo", ["Peter DeMarzo", "Ana Alvarez"]), "Peter DeMarzo");
  assert.equal(fullInstructorNames("P DeMarzo, A Alvarez", ["Ana Alvarez", "Peter DeMarzo"]), "Peter DeMarzo, Ana Alvarez");
  assert.equal(fullInstructorNames("J Smith", ["Peter DeMarzo"]), "J Smith");
  assert.equal(fullInstructorNames("K DeMarzo", ["Peter DeMarzo"]), "K DeMarzo");
});

test("gradingTotal adds the weights only when every component has one", () => {
  assert.equal(gradingTotal([{ weight_pct: 33 }, { weight_pct: 66 }]), 99);
  assert.equal(gradingTotal([{ weight_pct: 40 }, { weight_pct: 60 }]), 100);
  assert.equal(gradingTotal([{ weight_pct: 40 }, { weight_pct: null }]), null);
  assert.equal(gradingTotal([]), null);
});

test("courseTopics sorts courses by subject, title and, for narrow topics, a repeated description term", () => {
  for (const title of ["Entrepreneurship: Formation of New Ventures", "Startup Garage: Design", "People Operations: From Startup to Scaleup",
    "Angel and Venture Capital Financing", "Principled Entrepreneurial Leadership", "A Lab for Startups"]) {
    assert.ok(courseTopics({ subject: "STRAMGT", title }).includes("entrepreneurship"), title);
  }
  for (const title of ["Financial Accounting", "Adventures in Negotiation", "Data and Decisions - Base"]) {
    assert.ok(!courseTopics({ subject: "OIT", title }).includes("entrepreneurship"), title);
  }
  assert.deepEqual(courseTopics({ subject: "MKTG", title: "Marketing Management" }), ["marketing"]);
  assert.ok(courseTopics({ subject: "GSBGEN", title: "Climate Tech for Rapid Decarbonization" }).includes("climate"));
  assert.ok(courseTopics({ subject: "FINANCE", title: "Private Equity Investing Fundamentals" }).includes("private-equity"));
  assert.deepEqual(courseTopics({ subject: "FINANCE", title: "Angel and Venture Capital Financing" }).filter((t) => t === "private-equity" || t === "venture-capital"), ["venture-capital"]);
  assert.ok(courseTopics({ subject: "OB", title: "Interpersonal Dynamics" }).includes("soft-skills"));
  assert.ok(courseTopics({ subject: "ALP", title: "Product Management" }).includes("experiential"));
  assert.ok(courseTopics({ subject: "GSBGEN", title: "Winning Writing" }).includes("communication"));
  // Media "communications" is a sector, not the skill.
  assert.ok(!courseTopics({ subject: "MGTECON", title: "Economics of the Media, Entertainment, and Communications Sector" }).includes("communication"));
  // A description counts for a narrow topic only when it names it twice.
  const once = "Cases include a private equity firm.";
  const twice = "How private equity funds work, and how private equity firms create value.";
  assert.ok(!courseTopics({ subject: "GSBGEN", title: "Corporate Dilemmas", description: once }).includes("private-equity"));
  assert.ok(courseTopics({ subject: "GSBGEN", title: "Corporate Dilemmas", description: twice }).includes("private-equity"));
});

test("the topic filter keeps courses in that topic", () => {
  const all = [A, B, C];
  assert.deepEqual(filterCourses(all, { ...DEFAULT_FILTERS, topic: "entrepreneurship" }).map((c) => c.code), ["STRAMGT 353"]);
});

test("filtersFromParams opens the catalog from a Home link", () => {
  assert.deepEqual(filtersFromParams({}), DEFAULT_FILTERS);
  assert.deepEqual(filtersFromParams({ q: "finance" }), { ...DEFAULT_FILTERS, query: "finance" });
  assert.deepEqual(filtersFromParams({ q: ["a", "b"] }).query, "a");
  assert.equal(filtersFromParams({ q: "x".repeat(500) }).query.length, 100);
  assert.deepEqual(filtersFromParams({ filter: "no-cold-calls" }), { ...DEFAULT_FILTERS, noColdCalling: true });
  assert.deepEqual(filtersFromParams({ filter: ["startups", "no-cold-calls"] }), { ...DEFAULT_FILTERS, topic: "entrepreneurship", noColdCalling: true });
  assert.equal(filtersFromParams({ topic: "climate" }).topic, "climate");
  assert.equal(filtersFromParams({ topic: "not-a-topic" }).topic, "Any");
  // Unknown or inherited names change nothing.
  assert.deepEqual(filtersFromParams({ filter: ["sort", "toString", "__proto__"] }), DEFAULT_FILTERS);
});

test("descriptionExcerpt keeps whole sentences up to the limit", () => {
  const short = "A short description.";
  assert.equal(descriptionExcerpt(`  ${short}  `), short);
  const long = "First sentence here. Second sentence follows. " + "Third one is long ".repeat(30) + "end.";
  assert.equal(descriptionExcerpt(long, 50), "First sentence here. Second sentence follows.");
  const run = "word ".repeat(200).trim() + ".";
  const cut = descriptionExcerpt(run, 100);
  assert.ok(cut.endsWith("…") && cut.length <= 101);
});
