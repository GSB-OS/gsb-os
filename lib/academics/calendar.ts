// Academic calendar: types and pure helpers for /academics/calendar.
// Dates are ISO "YYYY-MM-DD" strings, read as calendar days with no time zone,
// so the same date shows the same weekday on the server and in every browser.

export const CATEGORIES = [
  "first_last_day", "gsb_deadline", "university_deadline", "exams", "no_classes", "irregular", "program",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type CalendarDate = {
  id: string;
  start: string;
  /** Inclusive: equal to start for a single day. */
  end: string;
  quarter: string;
  category: Category;
  event: string;
};

export type Quarter = {
  id: string;
  label: string;
  start: string;
  end: string;
  class_start: string | null;
  class_end: string | null;
};

export type AcademicCalendar = {
  source: string;
  accurate_as_of: string;
  quarters: Quarter[];
  dates: CalendarDate[];
};

export const CATEGORY_LABEL: Record<Category, string> = {
  first_last_day: "First or last day",
  gsb_deadline: "GSB deadline",
  university_deadline: "University deadline",
  exams: "Exams",
  no_classes: "No classes",
  irregular: "Schedule change",
  program: "Program",
};

/** Labels for the filter buttons, which name a group of dates. */
export const CATEGORY_FILTER_LABEL: Record<Category, string> = {
  first_last_day: "Start and end",
  gsb_deadline: "GSB deadlines",
  university_deadline: "University deadlines",
  exams: "Exams",
  no_classes: "Breaks",
  irregular: "Schedule changes",
  program: "Program events",
};

/** What each filter covers, shown on hover. */
export const CATEGORY_FILTER_HINT: Record<Category, string> = {
  first_last_day: "First and last days of classes",
  gsb_deadline: "Add/drop and pass/fail deadlines for GSB courses",
  university_deadline: "Deadlines for University courses, degree conferral and the like",
  exams: "Exam weeks and exam days",
  no_classes: "Holidays and recesses with no classes",
  irregular: "Days that follow another day's schedule",
  program: "MBA Program dates, like orientation and half-quarter starts",
};

export const isDeadline = (c: Category) => c === "gsb_deadline" || c === "university_deadline";

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Days since 1970-01-01 for an ISO date. */
export function dayNumber(iso: string): number {
  const [y, m, d] = parts(iso);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function isoFromDayNumber(n: number): string {
  const dt = new Date(n * DAY_MS);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(iso: string, days: number): string {
  return isoFromDayNumber(dayNumber(iso) + days);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(iso: string): number {
  return new Date(dayNumber(iso) * DAY_MS).getUTCDay();
}

/** "Thu, Nov 12", the format in voice-and-writing.md. */
export function formatDate(iso: string): string {
  const [, m, d] = parts(iso);
  return `${WEEKDAYS[weekday(iso)]}, ${MONTHS[m - 1]} ${d}`;
}

/** "Fri, Jul 24, 2026", for dates outside the quarter headings. */
export function formatDateWithYear(iso: string): string {
  return `${formatDate(iso)}, ${parts(iso)[0]}`;
}

/** "Mon, Nov 23 – Fri, Nov 27", or a single date. */
export function formatRange(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;
}

export function monthShort(iso: string): string {
  return MONTHS[parts(iso)[1] - 1];
}

export function dayOfMonth(iso: string): number {
  return parts(iso)[2];
}

/** The browser's local date as ISO. Call only in the browser, never during prerender. */
export function localTodayISO(now: Date): string {
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A date only PhD students need, like the dissertation deadline (user test, issue #110). */
export function isPhdOnly(d: Pick<CalendarDate, "event">): boolean {
  return /\bph\.?\s?d\b|\bdissertation\b|\bdoctoral\b/i.test(d.event);
}

/** The quarter today falls in, else the next one, else null. */
export function currentQuarter(quarters: Quarter[], today: string): Quarter | null {
  return quarters.find((q) => q.start <= today && today <= q.end) ?? quarters.find((q) => q.start > today) ?? null;
}

/** Dates that haven't ended yet, soonest first, ongoing ones included. PhD-only dates are left out. */
export function upcoming(dates: CalendarDate[], today: string, limit: number): CalendarDate[] {
  return dates
    .filter((d) => d.end >= today && !isPhdOnly(d))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
    .slice(0, limit);
}

/** "Today", "Tomorrow", "In 5 days", "Until Fri, Nov 27", "Ends today". */
export function relativeLabel(d: Pick<CalendarDate, "start" | "end">, today: string): string {
  if (d.start <= today && today <= d.end) {
    if (d.start === d.end) return "Today";
    return d.end === today ? "Ends today" : `Until ${formatDate(d.end)}`;
  }
  const days = dayNumber(d.start) - dayNumber(today);
  if (days === 1) return "Tomorrow";
  if (days < 0) return days === -1 ? "Yesterday" : `${-days} days ago`;
  return `In ${days} days`;
}

export function filterDates(dates: CalendarDate[], quarter: string, categories: ReadonlySet<Category>): CalendarDate[] {
  return dates.filter((d) => (quarter === "all" || d.quarter === quarter) && (categories.size === 0 || categories.has(d.category)));
}

// ---------- Quarter timeline ----------

export type DayKind = "class" | "no_classes" | "exams" | "off";

export type TimelineDay = {
  date: string;
  kind: DayKind;
  /** True when the date is outside the quarter's listed dates (padding to full weeks). */
  outside: boolean;
  markers: { category: Category; event: string }[];
};

export type TimelineWeek = { start: string; days: TimelineDay[] };

const covers = (d: CalendarDate, iso: string) => d.start <= iso && iso <= d.end;

/**
 * One column per week (Monday to Sunday) from the quarter's first listed date
 * to its last. Exams win over breaks, breaks over class days. Class days are
 * weekdays inside the quarter's class span. Every date that isn't an exam or a
 * break becomes a marker on its first day.
 */
export function buildTimeline(q: Quarter, dates: CalendarDate[]): TimelineWeek[] {
  const own = dates.filter((d) => d.quarter === q.id);
  const first = addDays(q.start, -((weekday(q.start) + 6) % 7));
  const weeks: TimelineWeek[] = [];
  for (let w = first; w <= q.end; w = addDays(w, 7)) {
    const days: TimelineDay[] = [];
    for (let i = 0; i < 7; i++) {
      const iso = addDays(w, i);
      const wd = weekday(iso);
      let kind: DayKind = "off";
      if (own.some((d) => d.category === "exams" && covers(d, iso))) kind = "exams";
      else if (own.some((d) => d.category === "no_classes" && covers(d, iso))) kind = "no_classes";
      else if (q.class_start && q.class_end && q.class_start <= iso && iso <= q.class_end && wd !== 0 && wd !== 6) kind = "class";
      const markers = own
        .filter((d) => d.start === iso && d.category !== "exams" && d.category !== "no_classes")
        .map((d) => ({ category: d.category, event: d.event }));
      days.push({ date: iso, kind, outside: iso < q.start || iso > q.end, markers });
    }
    weeks.push({ start: w, days });
  }
  return weeks;
}

export type TimelineMonth = { key: string; label: string; cells: (TimelineDay | null)[] };

/**
 * The quarter as calendar months, Monday first: one entry per month the
 * quarter touches, with null cells before the 1st so the days line up under
 * their weekday. Days outside the quarter are marked `outside`.
 */
export function buildMonths(q: Quarter, dates: CalendarDate[]): TimelineMonth[] {
  const byDate = new Map(buildTimeline(q, dates).flatMap((w) => w.days).map((d) => [d.date, d]));
  const months: TimelineMonth[] = [];
  for (let first = `${q.start.slice(0, 7)}-01`; first <= q.end; ) {
    const [y, m] = first.split("-").map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: (TimelineDay | null)[] = Array.from({ length: (weekday(first) + 6) % 7 }, () => null);
    for (let d = 1; d <= days; d++) {
      const iso = `${first.slice(0, 8)}${String(d).padStart(2, "0")}`;
      cells.push(byDate.get(iso) ?? { date: iso, kind: "off", outside: true, markers: [] });
    }
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
    months.push({ key: first.slice(0, 7), label, cells });
    first = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  }
  return months;
}

