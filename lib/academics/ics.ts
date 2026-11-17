// Builds an iCalendar (.ics, RFC 5545) file of academic calendar dates.
// Every date is an all-day event. In iCalendar an all-day DTEND is exclusive,
// so a range that ends on Fri, Nov 27 gets DTEND 20261128.

import { CATEGORY_LABEL, addDays, type CalendarDate, type Quarter } from "./calendar.ts";

export const ICS_UID_DOMAIN = "academic-calendar.gsb-os";

/** Escape a TEXT value: backslash, semicolon, comma and newlines. */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Fold a content line to at most 75 octets per line, continuing with CRLF and
 * one space. Splits only between characters, so UTF-8 sequences stay whole.
 */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let octets = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (octets + size > limit) {
      out.push(current);
      current = "";
      octets = 0;
    }
    current += ch;
    octets += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

const icsDate = (iso: string) => iso.replace(/-/g, "");

/** "20261111T180502Z" for DTSTAMP. */
export function icsTimestamp(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildIcs(dates: CalendarDate[], quarters: Quarter[], opts: { stamp: Date; calendarName: string }): string {
  const quarterLabel = new Map(quarters.map((q) => [q.id, q.label]));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GSB OS//Academic calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(opts.calendarName)}`,
  ];
  const stamp = icsTimestamp(opts.stamp);
  for (const d of dates) {
    const description =
      `${CATEGORY_LABEL[d.category]} · ${quarterLabel.get(d.quarter) ?? d.quarter}. ` +
      "From MyGSB's 2026-27 academic calendar. Dates can change, and course deadlines vary, so check MyGSB.";
    lines.push(
      "BEGIN:VEVENT",
      `UID:${d.id}@${ICS_UID_DOMAIN}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(d.start)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(d.end, 1))}`,
      `SUMMARY:${escapeText(d.event)}`,
      `DESCRIPTION:${escapeText(description)}`,
      `CATEGORIES:${escapeText(CATEGORY_LABEL[d.category])}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
