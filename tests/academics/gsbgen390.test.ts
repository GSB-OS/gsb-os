import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEADLINES, filterSponsors, nextDeadlineIndex, normalizeName, professorCount, professorHref, professorPath,
  type Sponsor,
} from "../../lib/academics/gsbgen390.ts";

const S: Sponsor[] = [
  { slug: "ada-aka", name: "Ada Aka", quarters: ["Autumn", "Winter", "Spring"] },
  { slug: "charles-oreilly", name: "Charles O'Reilly", quarters: ["Winter"] },
  { slug: "jose-nunez", name: "José Núñez", quarters: ["Autumn", "Spring"] },
];

test("filterSponsors with no query and all quarters returns everyone", () => {
  assert.equal(filterSponsors(S, "", "All").length, 3);
  assert.equal(filterSponsors(S, "   ", "All").length, 3);
});

test("filterSponsors filters by quarter", () => {
  assert.deepEqual(filterSponsors(S, "", "Winter").map((s) => s.slug), ["ada-aka", "charles-oreilly"]);
  assert.deepEqual(filterSponsors(S, "", "Spring").map((s) => s.slug), ["ada-aka", "jose-nunez"]);
});

test("filterSponsors ignores case, accents and punctuation", () => {
  assert.deepEqual(filterSponsors(S, "oreilly", "All").map((s) => s.slug), ["charles-oreilly"]);
  assert.deepEqual(filterSponsors(S, "O'REILLY", "All").map((s) => s.slug), ["charles-oreilly"]);
  assert.deepEqual(filterSponsors(S, "nunez", "All").map((s) => s.slug), ["jose-nunez"]);
});

test("filterSponsors needs every word, in any order", () => {
  assert.deepEqual(filterSponsors(S, "aka ada", "All").map((s) => s.slug), ["ada-aka"]);
  assert.deepEqual(filterSponsors(S, "ada reilly", "All"), []);
});

test("filterSponsors combines the query and the quarter", () => {
  assert.deepEqual(filterSponsors(S, "charles", "Autumn"), []);
});

test("normalizeName folds accents and spacing", () => {
  assert.equal(normalizeName("  José   Núñez "), "jose nunez");
});

test("nextDeadlineIndex finds the first deadline still ahead", () => {
  assert.equal(nextDeadlineIndex(DEADLINES, Date.parse("2026-09-01T00:00:00-07:00")), 0);
  // Today in the prototype's timeline: Autumn has passed, Winter is next.
  assert.equal(nextDeadlineIndex(DEADLINES, Date.parse("2026-11-11T12:00:00-08:00")), 1);
  // A minute after the Winter deadline, Spring is next.
  assert.equal(nextDeadlineIndex(DEADLINES, Date.parse("2027-01-06T16:01:00-08:00")), 2);
  assert.equal(nextDeadlineIndex(DEADLINES, Date.parse("2027-05-01T00:00:00-07:00")), -1);
});

test("deadlines are in quarter order", () => {
  assert.deepEqual(DEADLINES.map((d) => d.quarter), ["Autumn", "Winter", "Spring"]);
  const times = DEADLINES.map((d) => Date.parse(d.iso));
  assert.ok(times.every((t, i) => i === 0 || t > times[i - 1]));
});

test("sponsor names link to professor pages that exist", () => {
  assert.equal(professorPath("ada-aka"), "/academics/professors/ada-aka");
  const known = new Set(["ada-aka"]);
  assert.equal(professorHref("ada-aka", known), "/academics/professors/ada-aka");
  assert.equal(professorHref("no-page-yet", known), null);
});

test("professorCount pluralizes", () => {
  assert.equal(professorCount(1), "1 professor");
  assert.equal(professorCount(0), "0 professors");
  assert.equal(professorCount(197), "197 professors");
});
