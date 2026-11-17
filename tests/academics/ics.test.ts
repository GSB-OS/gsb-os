import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIcs, escapeText, foldLine, icsTimestamp } from "../../lib/academics/ics.ts";
import type { CalendarDate, Quarter } from "../../lib/academics/calendar.ts";

const QUARTERS: Quarter[] = [
  { id: "autumn-2026", label: "Autumn 2026", start: "2026-09-10", end: "2026-12-31", class_start: null, class_end: null },
  { id: "winter-2027", label: "Winter 2027", start: "2027-01-01", end: "2027-03-19", class_start: null, class_end: null },
];
const DATES: CalendarDate[] = [
  { id: "2026-11-23-aaaa1111", start: "2026-11-23", end: "2026-11-27", quarter: "autumn-2026", category: "no_classes", event: "Thanksgiving recess; no classes" },
  { id: "2026-12-14-bbbb2222", start: "2026-12-14", end: "2026-12-31", quarter: "autumn-2026", category: "no_classes", event: "Winter recess; no classes" },
  { id: "2027-01-18-cccc3333", start: "2027-01-18", end: "2027-01-18", quarter: "winter-2027", category: "no_classes", event: "Martin Luther King, Jr. Day; no classes" },
];
const STAMP = new Date(Date.UTC(2026, 10, 11, 18, 5, 2, 345));

/** Unfold lines and split the file into VEVENT property maps. */
function events(ics: string): Record<string, string>[] {
  const lines = ics.replace(/\r\n /g, "").split("\r\n");
  const out: Record<string, string>[] = [];
  let cur: Record<string, string> | null = null;
  for (const l of lines) {
    if (l === "BEGIN:VEVENT") cur = {};
    else if (l === "END:VEVENT") { out.push(cur!); cur = null; }
    else if (cur) { const i = l.indexOf(":"); cur[l.slice(0, i)] = l.slice(i + 1); }
  }
  return out;
}

test("escapeText escapes backslash, semicolon, comma and newlines", () => {
  assert.equal(escapeText("a\\b;c,d\ne"), "a\\\\b\\;c\\,d\\ne");
  assert.equal(escapeText("Martin Luther King, Jr. Day; no classes"), "Martin Luther King\\, Jr. Day\\; no classes");
  assert.equal(escapeText("line one\r\nline two"), "line one\\nline two");
});

test("foldLine keeps lines to 75 octets and never splits a UTF-8 character", () => {
  const long = "DESCRIPTION:" + "Exams · ".repeat(30);
  const folded = foldLine(long);
  const enc = new TextEncoder();
  for (const part of folded.split("\r\n")) assert.ok(enc.encode(part).length <= 75, part);
  assert.equal(folded.replace(/\r\n /g, ""), long);
  assert.equal(foldLine("SUMMARY:short"), "SUMMARY:short");
});

test("icsTimestamp is UTC without milliseconds", () => {
  assert.equal(icsTimestamp(STAMP), "20261111T180502Z");
});

test("all-day events use an exclusive end date", () => {
  const [thanksgiving, recess, mlk] = events(buildIcs(DATES, QUARTERS, { stamp: STAMP, calendarName: "Test" }));
  assert.equal(thanksgiving["DTSTART;VALUE=DATE"], "20261123");
  assert.equal(thanksgiving["DTEND;VALUE=DATE"], "20261128");
  assert.equal(recess["DTEND;VALUE=DATE"], "20270101"); // crosses the year
  assert.equal(mlk["DTSTART;VALUE=DATE"], "20270118");
  assert.equal(mlk["DTEND;VALUE=DATE"], "20270119");
});

test("each row gets a stable UID, escaped summary and its category", () => {
  const a = buildIcs(DATES, QUARTERS, { stamp: STAMP, calendarName: "Test" });
  const b = buildIcs(DATES, QUARTERS, { stamp: new Date(Date.UTC(2027, 0, 1)), calendarName: "Test" });
  const ea = events(a), eb = events(b);
  assert.deepEqual(ea.map((e) => e.UID), eb.map((e) => e.UID));
  assert.equal(ea[2].UID, "2027-01-18-cccc3333@academic-calendar.gsb-os");
  assert.equal(new Set(ea.map((e) => e.UID)).size, 3);
  assert.equal(ea[2].SUMMARY, "Martin Luther King\\, Jr. Day\\; no classes");
  assert.equal(ea[2].CATEGORIES, "No classes");
  assert.match(ea[2].DESCRIPTION, /^No classes · Winter 2027\. /);
  assert.equal(ea[0].DTSTAMP, "20261111T180502Z");
  assert.equal(ea[0].TRANSP, "TRANSPARENT");
});

test("the file is a valid VCALENDAR with CRLF line endings", () => {
  const ics = buildIcs(DATES, QUARTERS, { stamp: STAMP, calendarName: "GSB academic calendar, Autumn 2026" });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(ics.replace(/\r\n/g, "").includes("\n"), false);
  assert.match(ics, /X-WR-CALNAME:GSB academic calendar\\, Autumn 2026\r\n/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.equal(buildIcs([], QUARTERS, { stamp: STAMP, calendarName: "Empty" }).includes("VEVENT"), false);
});
