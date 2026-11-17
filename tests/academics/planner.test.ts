import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  INBOX_KEY, RULES, STORAGE_KEY, UNSCOPED_KEYS, checkPlan, csvToItems, itemFromCourse, makeCatalog, parseStoredPlan,
  planStorageKeys, planToCsv, sectionsOverlap, unguardCsvCell,
  slotAcademicYear, slotLabel, starterPlan, type Plan, type PlanItem, type PlannerData, type Section, type SlotId,
} from "../../lib/academics/planner.ts";

const data: PlannerData = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../prototype/data/academics/planner.json"), "utf8"));
const cat = makeCatalog(data);

function add(plan: Plan, code: string, slot: SlotId, over: Partial<PlanItem> = {}): PlanItem {
  const item = itemFromCourse(code, slot, cat);
  assert.ok(item, `${code} should be in the planner data`);
  Object.assign(item, over);
  plan.items.push(item);
  return item;
}

function req(plan: Plan, id: string) {
  return checkPlan(plan, cat).requirements.find((r) => r.id === id)!;
}

function custom(code: string, slot: SlotId, units: number, over: Partial<PlanItem> = {}): PlanItem {
  return { id: `${code}-${slot}`, slot, code, title: code, units, where: "GSB", basis: "letter", section: null, ...over };
}

test("the starter plan is the 16-unit first-year Autumn core plus Winter's two core courses", () => {
  const plan = starterPlan(cat);
  const check = checkPlan(plan, cat);
  assert.equal(check.quarters.A1.units, RULES.firstQuarterCore);
  assert.ok(!check.quarters.A1.flags.some((f) => f.text.includes("core units")));
  assert.equal(req(plan, "core").met, true);
  assert.equal(req(plan, "total").met, false);
});

test("slot labels and academic years follow the start year", () => {
  assert.equal(slotLabel("A1", 2026), "Autumn 2026");
  assert.equal(slotLabel("W1", 2026), "Winter 2027");
  assert.equal(slotLabel("S2", 2026), "Spring 2028");
  assert.equal(slotAcademicYear("U1", 2026), "2026-2027");
  assert.equal(slotAcademicYear("A2", 2025), "2026-2027");
});

test("a quarter over 20 units is an error, under 8 a warning, over 15 a lottery note", () => {
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [custom("X 1", "W1", 21)] };
  assert.ok(checkPlan(plan, cat).quarters.W1.flags.some((f) => f.level === "error"));
  plan.items = [custom("X 1", "W1", 6)];
  assert.ok(checkPlan(plan, cat).quarters.W1.flags.some((f) => f.level === "warning" && f.text.includes("permission")));
  plan.items = [custom("X 1", "W1", 17)];
  assert.ok(checkPlan(plan, cat).quarters.W1.flags.some((f) => f.text.includes("lottery")));
});

test("core counts only in the first year and GSB Summer units don't count", () => {
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  const late = add(plan, "ACCT 210", "A2");
  const summer = add(plan, "STRAMGT 353", "U1");
  const check = checkPlan(plan, cat);
  assert.equal(check.countsByItem[late.id], 0);
  assert.equal(check.countsByItem[summer.id], 0);
  assert.equal(req(plan, "core").met, false);
});

test("independent study counts up to 4 units in total", () => {
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  const a = add(plan, "GSBGEN 390", "W2", { units: 3 });
  const b = add(plan, "GSBGEN 390", "S2", { units: 3 });
  const check = checkPlan(plan, cat);
  assert.equal(check.countsByItem[a.id] + check.countsByItem[b.id], RULES.independentCap);
  assert.ok(check.itemFlags[b.id].some((f) => f.text.includes("independent study")));
  assert.ok(!check.itemFlags[b.id]?.some((f) => f.text.includes("Already in your plan")), "390 can repeat");
});

test("GSBGEN 390 is pass/fail only and its units must be 1 to 4", () => {
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  const it = add(plan, "GSBGEN 390", "W2", { basis: "letter", units: 5 });
  const texts = checkPlan(plan, cat).itemFlags[it.id].map((f) => f.text);
  assert.ok(texts.some((t) => t.includes("pass/fail only")));
  assert.ok(texts.some((t) => t.includes("1 to 4")));
});

test("across-the-street courses under 100 don't count, and ATS units cap the GSB rule", () => {
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  const low = data.ats.find((a) => a.number !== null && a.number < 100)!;
  const lowItem = add(plan, low.code, "W2");
  assert.equal(checkPlan(plan, cat).countsByItem[lowItem.id], 0);

  plan.items = [custom("GSB 1", "A1", 75), custom("CS 200", "W2", 15, { where: "ATS" })];
  const gsb = req(plan, "gsb");
  assert.equal(gsb.planned, "75");
  assert.equal(gsb.met, false);
});

test("pass/fail units over 10 break the letter-grade rule at 90 units", () => {
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [custom("A", "W1", 79), custom("B", "S1", 11, { basis: "pf" })] };
  const r = req(plan, "letter");
  assert.equal(r.met, false);
  plan.items[1].units = 10;
  plan.items[0].units = 80;
  assert.equal(req(plan, "letter").met, true);
});

test("Management Foundations needs 15 first-year letter units from 3 categories", () => {
  const byCat = new Map<string, string>();
  for (const c of data.courses) if (c.mf && c.units[0] >= 3 && c.sections.Winter && !byCat.has(c.mf)) byCat.set(c.mf, c.code);
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  const [c1, c2] = [...byCat.values()];
  add(plan, c1, "W1"); add(plan, c2, "W1");
  assert.equal(req(plan, "mf").met, false);
  for (const code of [...byCat.values()].slice(2, 5)) add(plan, code, "S1");
  const mf = req(plan, "mf");
  assert.equal(mf.met, true, mf.planned);
  // The same courses in the second year don't count toward it.
  for (const i of plan.items) i.slot = "W2";
  assert.equal(req(plan, "mf").met, false);
});

test("sections conflict only when days, times and dates all overlap", () => {
  const s = (over: Partial<Section>): Section => ({
    section: "01", days: ["Mon", "Thu"], start: "10:00", end: "11:45", from: "2027-01-04", to: "2027-03-12", professors: [], ...over,
  });
  assert.equal(sectionsOverlap(s({}), s({ start: "11:30", end: "13:00" })), true);
  assert.equal(sectionsOverlap(s({}), s({ start: "11:45", end: "13:00" })), false, "back to back is fine");
  assert.equal(sectionsOverlap(s({}), s({ days: ["Tue", "Fri"] })), false);
  assert.equal(sectionsOverlap(s({ to: "2027-02-05" }), s({ from: "2027-02-08" })), false, "first and second half");
  assert.equal(sectionsOverlap(s({}), s({ start: "", end: "" })), false);
});

test("two single-section courses meeting at the same time are flagged in the quarter", () => {
  // Find two 2026-27 Winter courses with one section each that overlap.
  const single = data.courses.filter((c) => c.kind === "elective" && c.sections.Winter?.length === 1 && c.sections.Winter[0].start);
  let pair: [string, string] | null = null;
  for (let i = 0; i < single.length && !pair; i++) {
    for (let j = i + 1; j < single.length && !pair; j++) {
      if (sectionsOverlap(single[i].sections.Winter![0], single[j].sections.Winter![0])) pair = [single[i].code, single[j].code];
    }
  }
  assert.ok(pair, "the data should contain at least one clash");
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  add(plan, pair[0], "W1"); add(plan, pair[1], "W1");
  assert.equal(checkPlan(plan, cat).quarters.W1.conflicts.length, 1);
});

test("a course outside its quarter is flagged only in the year the data covers", () => {
  const autumnOnly = data.courses.find((c) => c.kind === "elective" && c.sections.Autumn && Object.keys(c.sections).length === 1)!;
  const plan: Plan = { version: 1, startYear: 2026, ger: "not_yet", items: [] };
  const it = add(plan, autumnOnly.code, "W1");
  assert.ok(checkPlan(plan, cat).itemFlags[it.id].some((f) => f.text.startsWith("Not offered")));
  it.slot = "W2"; // Winter 2028: no schedule yet
  assert.ok(!checkPlan(plan, cat).itemFlags[it.id].some((f) => f.text.startsWith("Not offered")));
});

test("a full plan that meets every rule passes", () => {
  const plan = starterPlan(cat);
  plan.ger = "done";
  const mf = data.courses.filter((c) => c.mf && c.units[0] === 3 && c.basis !== "pf");
  const cats = new Set<string>();
  for (const c of mf) if (!cats.has(c.mf!) && cats.size < 3) { cats.add(c.mf!); add(plan, c.code, "S1"); }
  add(plan, mf.find((c) => !plan.items.some((i) => i.code === c.code))!.code, "W1");
  add(plan, mf.find((c) => !plan.items.some((i) => i.code === c.code))!.code, "W1");
  const fill = (slot: SlotId, units: number) => plan.items.push(custom(`ELEC ${slot}`, slot, units));
  const counted = () => checkPlan(plan, cat).counted;
  fill("W1", 15 - 6 - 6); fill("S1", 15 - 9); fill("A2", 15); fill("W2", 15); fill("S2", 90 - counted() - 0);
  const check = checkPlan(plan, cat);
  const failed = check.requirements.filter((r) => !r.met).map((r) => `${r.label}: ${r.planned}`);
  assert.deepEqual(failed, []);
  assert.equal(check.counted, 90);
});

test("CSV round-trips in the template's column order", () => {
  const plan = starterPlan(cat);
  add(plan, "GSBGEN 390", "W2", { units: 2 });
  const csv = planToCsv(plan, cat);
  assert.ok(csv.startsWith("Quarter,Code,Course,Area,Requirement,Units,Where,Basis\n"));
  assert.ok(csv.includes("Autumn Y1,ACCT 210,Financial Accounting,Analytic Foundations,Financial Accounting,3,GSB,Letter"));
  const { items, skipped } = csvToItems(csv, cat);
  assert.deepEqual(skipped, []);
  assert.deepEqual(items.map((i) => [i.slot, i.code, i.units, i.basis]), plan.items.map((i) => [i.slot, i.code, i.units, i.basis]));
});

test("stored plans are validated before use", () => {
  assert.equal(parseStoredPlan(null), null);
  assert.equal(parseStoredPlan("not json"), null);
  assert.equal(parseStoredPlan(JSON.stringify({ version: 2, items: [] })), null);
  const p = parseStoredPlan(JSON.stringify({ version: 1, ger: "bogus", items: [{ code: "X", slot: "ZZ", units: 3 }, { code: "Y", slot: "W1", units: 3 }] }));
  assert.equal(p?.ger, "not_yet");
  assert.deepEqual(p?.items.map((i) => i.code), ["Y"]);
});

test("each student's plan has its own storage keys", () => {
  const a = planStorageKeys(1);
  const b = planStorageKeys(2);
  assert.notEqual(a.plan, b.plan);
  assert.notEqual(a.inbox, b.inbox);
  assert.equal(planStorageKeys(1).plan, a.plan);
  for (const k of [a.plan, a.inbox, b.plan, b.inbox]) assert.ok(!UNSCOPED_KEYS.includes(k as never), k);
  assert.deepEqual([...UNSCOPED_KEYS], [STORAGE_KEY, INBOX_KEY]);
});

test("CSV export can't turn a course title into a spreadsheet formula", () => {
  const plan = starterPlan(cat);
  const titles = ['=HYPERLINK("https://example.test","x")', "+1 idea", "-minus", "@mention", "'=already quoted", "Plain title"];
  titles.forEach((title, n) => plan.items.push({
    id: `t${n}`, slot: "W2", code: `TEST ${100 + n}`, title, units: 3, where: "ATS", basis: "letter", section: null,
  }));
  const csv = planToCsv(plan, cat);
  for (const line of csv.trim().split("\n")) {
    for (const cell of line.split(",")) assert.doesNotMatch(cell.replace(/^"/, ""), /^[=+\-@\t\r]/, line);
  }
  assert.ok(csv.includes(`"'=HYPERLINK(""https://example.test"",""x"")"`));
  assert.ok(csv.includes(",''=already quoted,"));
  const { items } = csvToItems(csv, cat);
  assert.deepEqual(items.filter((i) => i.code.startsWith("TEST ")).map((i) => i.title), titles);
});

test("unguardCsvCell takes exactly one guard apostrophe off", () => {
  assert.equal(unguardCsvCell("'=SUM(A1)"), "=SUM(A1)");
  assert.equal(unguardCsvCell("''=SUM(A1)"), "'=SUM(A1)");
  assert.equal(unguardCsvCell("'plain"), "'plain");
  assert.equal(unguardCsvCell("-3"), "-3");
});
