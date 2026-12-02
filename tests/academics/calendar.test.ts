import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, buildMonths, buildTimeline, filterDates, formatDate, formatDateWithYear, formatRange, localTodayISO, relativeLabel, upcoming, weekday,
  type CalendarDate, type Category, type Quarter,
} from "../../lib/academics/calendar.ts";

function row(start: string, category: Category, event: string, end = start, quarter = "autumn-2026"): CalendarDate {
  return { id: `${start}-${event}`, start, end, quarter, category, event };
}

const AUTUMN: Quarter = {
  id: "autumn-2026", label: "Autumn 2026", start: "2026-09-10", end: "2026-12-31",
  class_start: "2026-09-22", class_end: "2026-12-04",
};
const DATES = [
  row("2026-09-10", "program", "MBA1 Program begins"),
  row("2026-09-22", "first_last_day", "First day of quarter"),
  row("2026-09-28", "gsb_deadline", "Deadline to add/drop GSB courses"),
  row("2026-11-03", "no_classes", "Democracy Day"),
  row("2026-11-13", "university_deadline", "Deadline to declare Credit-No Credit"),
  row("2026-11-23", "no_classes", "Thanksgiving recess; no classes", "2026-11-27"),
  row("2026-12-04", "first_last_day", "Last day of GSB and University classes"),
  row("2026-12-07", "exams", "Final exams", "2026-12-11"),
  row("2027-01-04", "first_last_day", "First day of quarter", "2027-01-04", "winter-2027"),
];

test("dates format as in the writing guide, independent of time zone", () => {
  assert.equal(formatDate("2026-11-12"), "Thu, Nov 12");
  assert.equal(formatDate("2027-01-01"), "Fri, Jan 1");
  assert.equal(formatDateWithYear("2026-07-24"), "Fri, Jul 24, 2026");
  assert.equal(formatRange("2026-11-23", "2026-11-27"), "Mon, Nov 23 – Fri, Nov 27");
  assert.equal(formatRange("2026-09-28", "2026-09-28"), "Mon, Sep 28");
});

test("addDays crosses months, years and leap days", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(weekday("2026-09-28"), 1);
});

test("localTodayISO reads the local calendar day", () => {
  assert.equal(localTodayISO(new Date(2026, 10, 11, 23, 59)), "2026-11-11");
  assert.equal(localTodayISO(new Date(2027, 0, 1, 0, 0)), "2027-01-01");
});

test("coming up starts today, keeps ongoing ranges and drops past dates", () => {
  const next = upcoming(DATES, "2026-11-24", 3).map((d) => d.event);
  assert.deepEqual(next, ["Thanksgiving recess; no classes", "Last day of GSB and University classes", "Final exams"]);
  assert.deepEqual(upcoming(DATES, "2026-11-13", 1).map((d) => d.event), ["Deadline to declare Credit-No Credit"]);
  assert.deepEqual(upcoming(DATES, "2027-02-01", 5), []);
});

test("relative labels", () => {
  const range = { start: "2026-11-23", end: "2026-11-27" };
  assert.equal(relativeLabel({ start: "2026-11-13", end: "2026-11-13" }, "2026-11-13"), "Today");
  assert.equal(relativeLabel({ start: "2026-11-13", end: "2026-11-13" }, "2026-11-12"), "Tomorrow");
  assert.equal(relativeLabel({ start: "2026-11-13", end: "2026-11-13" }, "2026-11-11"), "In 2 days");
  assert.equal(relativeLabel(range, "2026-11-24"), "Until Fri, Nov 27");
  assert.equal(relativeLabel(range, "2026-11-27"), "Ends today");
});

test("filters by quarter and category; no category selected shows all", () => {
  const none = new Set<Category>();
  assert.equal(filterDates(DATES, "all", none).length, DATES.length);
  assert.equal(filterDates(DATES, "winter-2027", none).length, 1);
  const deadlines = new Set<Category>(["gsb_deadline", "university_deadline"]);
  assert.deepEqual(filterDates(DATES, "autumn-2026", deadlines).map((d) => d.start), ["2026-09-28", "2026-11-13"]);
});

test("timeline: whole weeks from Monday, with class days, breaks, exams and markers", () => {
  const weeks = buildTimeline(AUTUMN, DATES);
  assert.equal(weeks[0].start, "2026-09-07");
  assert.equal(weeks.at(-1)!.days.at(-1)!.date, "2027-01-03");
  assert.ok(weeks.every((w) => w.days.length === 7 && weekday(w.start) === 1));
  const day = (iso: string) => weeks.flatMap((w) => w.days).find((d) => d.date === iso)!;
  assert.equal(day("2026-09-07").outside, true);
  assert.equal(day("2026-09-21").kind, "off"); // before classes start
  assert.equal(day("2026-09-22").kind, "class");
  assert.equal(day("2026-09-26").kind, "off"); // Saturday
  assert.equal(day("2026-11-03").kind, "no_classes");
  assert.equal(day("2026-11-25").kind, "no_classes");
  assert.equal(day("2026-12-09").kind, "exams");
  assert.equal(day("2026-12-14").kind, "off");
  assert.deepEqual(day("2026-09-28").markers, [{ category: "gsb_deadline", event: "Deadline to add/drop GSB courses" }]);
  assert.deepEqual(day("2026-11-23").markers, []); // breaks show only as fills
});

test("timeline: exams win over breaks", () => {
  const q: Quarter = { ...AUTUMN, start: "2026-10-26", end: "2026-10-30" };
  const weeks = buildTimeline(q, [
    row("2026-10-26", "no_classes", "Break", "2026-10-30"),
    row("2026-10-27", "exams", "Exams", "2026-10-28"),
  ]);
  assert.deepEqual(weeks[0].days.slice(0, 5).map((d) => d.kind), ["no_classes", "exams", "exams", "no_classes", "no_classes"]);
});

// User test fixes (issue #110).
import { currentQuarter, isPhdOnly } from "../../lib/academics/calendar.ts";

test("Coming up leaves out PhD-only dates", () => {
  assert.equal(isPhdOnly({ event: "Deadline to submit PhD dissertation" }), true);
  assert.equal(isPhdOnly({ event: "Doctoral oral exams" }), true);
  assert.equal(isPhdOnly({ event: "Last day of GSB and University classes" }), false);
  const next = upcoming(
    [row("2026-12-04", "university_deadline", "Deadline to submit PhD dissertation"), row("2026-12-04", "first_last_day", "Last day of classes")],
    "2026-11-17", 4,
  );
  assert.deepEqual(next.map((d) => d.event), ["Last day of classes"]);
});

test("currentQuarter is the quarter today falls in, else the next one", () => {
  const qs: Quarter[] = [
    { id: "summer-2026", label: "Summer 2026", start: "2026-06-20", end: "2026-09-15", class_start: null, class_end: null },
    { id: "autumn-2026", label: "Autumn 2026", start: "2026-09-16", end: "2026-12-15", class_start: null, class_end: null },
    { id: "winter-2027", label: "Winter 2027", start: "2027-01-04", end: "2027-03-20", class_start: null, class_end: null },
  ];
  assert.equal(currentQuarter(qs, "2026-11-17")?.id, "autumn-2026");
  assert.equal(currentQuarter(qs, "2026-12-20")?.id, "winter-2027");
  assert.equal(currentQuarter(qs, "2027-06-01"), null);
});

test("months: one calendar per month the quarter touches, Monday first", () => {
  const months = buildMonths(AUTUMN, DATES);
  assert.deepEqual(months.map((m) => m.label), ["September", "October", "November", "December"]);
  const sep = months[0];
  // Sep 1, 2026 is a Tuesday: one blank cell before it.
  assert.equal(sep.cells[0], null);
  assert.equal(sep.cells[1]?.date, "2026-09-01");
  assert.equal(sep.cells.filter(Boolean).length, 30);
  assert.equal(sep.cells[1]?.outside, true); // before the quarter's first date
  const day = (iso: string) => months.flatMap((m) => m.cells).find((c) => c?.date === iso)!;
  assert.equal(day("2026-09-22").kind, "class");
  assert.equal(day("2026-12-09").kind, "exams");
  assert.deepEqual(day("2026-09-28").markers, [{ category: "gsb_deadline", event: "Deadline to add/drop GSB courses" }]);
});

