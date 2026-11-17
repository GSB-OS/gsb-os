import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ATS_DEFAULT_FILTERS, EXPLORE_COURSES_URL, atsRankScore, filterAts, plural, quarterLabel,
  sortAts, subjectCounts, type AtsCourseSummary,
} from "../../lib/academics/ats.ts";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

function course(over: Partial<AtsCourseSummary>): AtsCourseSummary {
  return {
    code: "TEST 100", slug: "test-100", title: "Test", subject: "TEST", units: "3", quarters: ["Autumn"],
    gsb_students: 1, counts_toward_degree: true, rating: null, num_ratings: 0, hours: null,
    ...over,
  };
}

const CS = course({ code: "CS 106A", slug: "cs-106a", title: "Programming Methodology", subject: "CS", units: "3–5",
  quarters: ["Autumn", "Winter"], gsb_students: 20, rating: 4.4, num_ratings: 900, hours: 11.2 });
const ME = course({ code: "ME 368A", slug: "me-368a", title: "Product Making", subject: "ME", quarters: ["Spring"],
  gsb_students: 8, rating: 5.0, num_ratings: 3, hours: 4.5 });
const DES = course({ code: "DESIGN 259", slug: "design-259", title: "Designing Your Life", subject: "DESIGN",
  quarters: ["Winter"], gsb_students: 8, rating: 4.8, num_ratings: 400, hours: 5.9 });
const LAW = course({ code: "LAW 7001", slug: "law-7001", title: "Negotiation", subject: "LAW", gsb_students: 30 });
const ARAB = course({ code: "ARABLANG 1A", slug: "arablang-1a", subject: "ARABLANG", counts_toward_degree: false,
  rating: 4.7, num_ratings: 64, hours: 8.9 });
const ALL = [CS, ME, DES, LAW, ARAB];
const codes = (xs: AtsCourseSummary[]) => xs.map((c) => c.code);

test("default sort is most GSB students, ties by code", () => {
  assert.deepEqual(codes(filterAts(ALL, ATS_DEFAULT_FILTERS)), ["LAW 7001", "CS 106A", "DESIGN 259", "ME 368A", "ARABLANG 1A"]);
});

test("search matches code with or without the space, title and department", () => {
  assert.deepEqual(codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, query: "cs106a" })), ["CS 106A"]);
  assert.deepEqual(codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, query: "designing" })), ["DESIGN 259"]);
  assert.deepEqual(codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, query: "law" })), ["LAW 7001"]);
});

test("department and quarter filters", () => {
  assert.deepEqual(codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, subject: "ME" })), ["ME 368A"]);
  assert.deepEqual(codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, quarter: "Winter" })), ["CS 106A", "DESIGN 259"]);
});

test("toggles: has ratings, under 6 hours, counts toward the MBA", () => {
  assert.equal(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, hasRatings: true }).length, 4);
  assert.deepEqual(codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, light: true, sort: "hours" })), ["ME 368A", "DESIGN 259"]);
  assert.ok(!codes(filterAts(ALL, { ...ATS_DEFAULT_FILTERS, countsOnly: true })).includes("ARABLANG 1A"));
});

test("highest rated uses the Bayesian average and puts unrated courses last", () => {
  // A 5.0 from 3 ratings doesn't beat a 4.8 from 400.
  assert.deepEqual(codes(sortAts(ALL, "rating")), ["DESIGN 259", "ARABLANG 1A", "ME 368A", "CS 106A", "LAW 7001"]);
  assert.equal(atsRankScore({ rating: null, num_ratings: 0 }), null);
  const few = atsRankScore({ rating: 5, num_ratings: 3 })!;
  assert.ok(few < 5 && few > 4.5);
});

test("lightest hours sorts ascending with missing hours last", () => {
  assert.deepEqual(codes(sortAts(ALL, "hours")), ["ME 368A", "DESIGN 259", "ARABLANG 1A", "CS 106A", "LAW 7001"]);
});

// Carta needs a SUNet login, so the committed ATS data holds aggregates only.
test("ATS data holds no review text or review counts", () => {
  const dir = path.join(import.meta.dirname, "../../prototype/data/academics");
  const index = JSON.parse(readFileSync(path.join(dir, "ats-courses.json"), "utf8"));
  assert.ok(!("reviews" in index.stats));
  for (const c of index.courses) assert.ok(!("review_count" in c), c.code);
  const files = readdirSync(path.join(dir, "ats")).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, index.courses.length);
  for (const f of files) {
    const c = JSON.parse(readFileSync(path.join(dir, "ats", f), "utf8"));
    assert.ok(!("reviews" in c) && !("review_count" in c), f);
  }
});

test("labels and links", () => {
  assert.equal(quarterLabel("Autumn"), "Autumn 2024");
  assert.equal(quarterLabel("Spring"), "Spring 2025");
  assert.equal(plural(1, "GSB student"), "1 GSB student");
  assert.equal(plural(1521, "rating"), "1,521 ratings");
  assert.equal(EXPLORE_COURSES_URL("MS&E 273"), "https://explorecourses.stanford.edu/search?q=MS%26E%20273");
  assert.deepEqual(subjectCounts([CS, LAW, course({ subject: "CS" })]), [{ subject: "CS", count: 2 }, { subject: "LAW", count: 1 }]);
});
