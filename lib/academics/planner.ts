// Course planner: the plan model and the degree rules it is checked against.
//
// Rules come from MyGSB's academic policies for students entering 2026-27
// (read 21 September 2026, as captured in the student-made planner template in
// docs/sources/mba-course-planner-template.xlsx) and the survival guide, ch. 13.
// They change, so re-check them each year. See docs/modules/academics-planner.md.
//
// The plan holds course codes, quarters, units and grading basis only. It never
// holds grades, GPA or bids (CLAUDE.md rule 1).

export type Quarter = "Autumn" | "Winter" | "Spring" | "Summer";
export type SlotId = "A1" | "W1" | "S1" | "U1" | "A2" | "W2" | "S2";
export type Basis = "letter" | "pf";
export type Where = "GSB" | "ATS";

export const SLOTS: { id: SlotId; quarter: Quarter; year: 1 | 2; summer: boolean }[] = [
  { id: "A1", quarter: "Autumn", year: 1, summer: false },
  { id: "W1", quarter: "Winter", year: 1, summer: false },
  { id: "S1", quarter: "Spring", year: 1, summer: false },
  { id: "U1", quarter: "Summer", year: 1, summer: true },
  { id: "A2", quarter: "Autumn", year: 2, summer: false },
  { id: "W2", quarter: "Winter", year: 2, summer: false },
  { id: "S2", quarter: "Spring", year: 2, summer: false },
];

export const RULES = {
  totalUnits: 90,
  gsbLetterUnits: 70,
  gsbUnits: 80, // of the units that count, at least 80 from GSB courses, so at most 10 across the street
  letterUnits: 80, // of the units that count, at least 80 for a letter grade, so at most 10 pass/fail
  quartersEnrolled: 6,
  mfUnits: 15,
  mfCategories: 3,
  minLoad: 8, // fewer needs the MBA Program's permission
  lightLoad: 12,
  lotteryCap: 15, // the lottery stops at 15 units, the rest is added at open enrollment
  maxLoad: 20, // hard ceiling, no exceptions
  firstQuarterCore: 16,
  independentCap: 4, // GSBGEN 390 and other independent study, counted toward the degree
  atsMinNumber: 100, // across-the-street courses numbered under 100 don't count
} as const;

export const CORE_REQUIREMENTS = [
  "Managing Groups & Teams",
  "Organizational Behavior",
  "Leadership Laboratory",
  "Leading with Values",
  "Financial Accounting",
  "Finance",
  "Optimization & Simulation Modeling",
  "Data & Decisions",
  "Managerial Economics",
] as const;

export const MF_CATEGORIES = ["Foundations+", "Marketing", "Operations", "Strategy", "Strategy Beyond Markets"] as const;

export interface Section {
  section: string;
  days: string[]; // "Mon", "Tue", ...
  start: string; // "10:00", 24-hour, empty when not scheduled
  end: string;
  from: string; // ISO dates of the section's first and last class
  to: string;
  professors: string[];
}

export interface PlannerCourse {
  code: string;
  slug: string;
  title: string;
  units: [number, number];
  kind: "core" | "foundations" | "elective";
  core: string | null;
  mf: string | null;
  level: string | null;
  basis: "letter" | "pf" | "either";
  independent: boolean;
  sections: Partial<Record<Quarter, Section[]>>;
}

export interface AtsCourse {
  code: string;
  title: string;
  units: [number, number];
  quarters: string[];
  gsb_students: number;
  number: number | null;
  hours: number | null;
  rating: number | null;
}

export interface PlannerData {
  year: string; // "2026-2027", the year the section data covers
  built: string;
  courses: PlannerCourse[];
  ats: AtsCourse[];
}

export interface PlanItem {
  id: string;
  slot: SlotId;
  code: string;
  title: string;
  units: number;
  where: Where;
  basis: Basis;
  section: string | null;
}

export type GerStatus = "not_yet" | "planned" | "done";

export interface Plan {
  version: 1;
  startYear: number; // the calendar year of Autumn Y1
  ger: GerStatus;
  items: PlanItem[];
}

export type Level = "error" | "warning" | "info";
export interface Flag {
  level: Level;
  text: string;
  itemId?: string;
}

export interface RequirementResult {
  id: string;
  label: string;
  required: string;
  planned: string;
  met: boolean;
  detail: string;
}

export interface QuarterResult {
  slot: SlotId;
  units: number;
  flags: Flag[];
  conflicts: [string, string][];
}

export interface PlanCheck {
  counted: number;
  requirements: RequirementResult[];
  quarters: Record<SlotId, QuarterResult>;
  itemFlags: Record<string, Flag[]>;
  countsByItem: Record<string, number>;
}

// ---------- Dates and labels ----------

export function slotInfo(id: SlotId) {
  return SLOTS.find((s) => s.id === id)!;
}

/** Calendar year a slot falls in, e.g. Winter Y1 of a 2026 start is 2027. */
export function slotCalendarYear(id: SlotId, startYear: number): number {
  const s = slotInfo(id);
  const base = startYear + (s.year - 1);
  return s.quarter === "Autumn" ? base : base + 1;
}

/** Academic year a slot belongs to, e.g. "2026-2027". Summer closes the first year. */
export function slotAcademicYear(id: SlotId, startYear: number): string {
  const first = startYear + (slotInfo(id).year - 1);
  return `${first}-${first + 1}`;
}

export function slotLabel(id: SlotId, startYear: number): string {
  return `${slotInfo(id).quarter} ${slotCalendarYear(id, startYear)}`;
}

export function slotShort(id: SlotId): string {
  const s = slotInfo(id);
  return s.summer ? "Summer" : `${s.quarter} Y${s.year}`;
}

// ---------- Times ----------

function minutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function sectionsOverlap(a: Section, b: Section): boolean {
  if (!a.start || !b.start || !a.end || !b.end) return false;
  if (!a.days.some((d) => b.days.includes(d))) return false;
  if (!(minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end))) return false;
  if (a.from && a.to && b.from && b.to && (a.to < b.from || b.to < a.from)) return false; // half-quarter courses
  return true;
}

export function formatTime(t: string): string {
  const m = minutes(t);
  const h = Math.floor(m / 60);
  const suffix = h >= 12 ? "pm" : "am";
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${suffix}`;
}

// ---------- Lookups ----------

export interface Catalog {
  data: PlannerData;
  gsb: Map<string, PlannerCourse>;
  ats: Map<string, AtsCourse>;
}

export function makeCatalog(data: PlannerData): Catalog {
  return {
    data,
    gsb: new Map(data.courses.map((c) => [c.code, c])),
    ats: new Map(data.ats.map((c) => [c.code, c])),
  };
}

/** The section the student picked, or the only one offered that quarter. */
export function resolvedSection(item: PlanItem, cat: Catalog): Section | null {
  const c = cat.gsb.get(item.code);
  const list = c?.sections[slotInfo(item.slot).quarter] ?? [];
  if (item.section) return list.find((s) => s.section === item.section) ?? null;
  return list.length === 1 ? list[0] : null;
}

function atsNumber(code: string): number | null {
  const m = code.split(" ").pop()?.match(/^\d+/);
  return m ? Number(m[0]) : null;
}

// ---------- Building plans ----------

let counter = 0;
export function newId(): string {
  counter += 1;
  return `i${Date.now().toString(36)}${counter.toString(36)}`;
}

export function itemFromCourse(code: string, slot: SlotId, cat: Catalog, id?: string): PlanItem | null {
  const g = cat.gsb.get(code);
  if (g) {
    return {
      id: id ?? newId(), slot, code, title: g.title, units: g.units[1] || g.units[0], where: "GSB",
      basis: g.basis === "pf" ? "pf" : "letter", section: null,
    };
  }
  const a = cat.ats.get(code);
  if (a) return { id: id ?? newId(), slot, code, title: a.title, units: a.units[1] || a.units[0], where: "ATS", basis: "letter", section: null };
  return null;
}

/** The first-year core at base level: the fixed 16 Autumn units plus Winter's two. */
export const DEFAULT_CORE: [string, SlotId][] = [
  ["OB 205", "A1"], ["ACCT 210", "A1"], ["FINANCE 201", "A1"], ["OB 206", "A1"], ["OIT 245", "A1"],
  ["OB 209", "A1"], ["GSBGEN 208", "A1"], ["OIT 274", "W1"], ["MGTECON 200", "W1"],
];

export function starterPlan(cat: Catalog, startYear = 2026): Plan {
  // Fixed ids: the starter plan is rendered on the server, where time-based ids aren't allowed.
  const items = DEFAULT_CORE.map(([code, slot]) => itemFromCourse(code, slot, cat, `core-${code.replace(" ", "-")}`)).filter((i): i is PlanItem => i !== null);
  return { version: 1, startYear, ger: "not_yet", items };
}

// ---------- Checking ----------

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function checkPlan(plan: Plan, cat: Catalog): PlanCheck {
  const itemFlags: Record<string, Flag[]> = {};
  const flag = (id: string, level: Level, text: string) => (itemFlags[id] ??= []).push({ level, text, itemId: id });
  const order = new Map(SLOTS.map((s, i) => [s.id, i]));
  const items = [...plan.items].sort((a, b) => order.get(a.slot)! - order.get(b.slot)!);

  // Units that count toward the 90, item by item.
  const countsByItem: Record<string, number> = {};
  let independentUsed = 0;
  const seen = new Map<string, PlanItem>();
  for (const it of items) {
    const s = slotInfo(it.slot);
    const g = cat.gsb.get(it.code);
    let counts = it.units;
    if (it.where === "GSB" && s.summer) {
      counts = 0;
      flag(it.id, "warning", "GSB courses in Summer don't count toward the 90 units.");
    }
    if (g?.kind === "core" && s.year !== 1) {
      counts = 0;
      flag(it.id, "warning", "Core courses count only in the first year.");
    }
    if (it.where === "ATS") {
      const n = atsNumber(it.code);
      if (n !== null && n < RULES.atsMinNumber) {
        counts = 0;
        flag(it.id, "warning", "Courses numbered under 100 don't count toward the degree.");
      }
    }
    if (g?.independent && counts > 0) {
      const room = Math.max(0, RULES.independentCap - independentUsed);
      if (counts > room) flag(it.id, "warning", `Only ${RULES.independentCap} units of independent study count toward the degree.`);
      independentUsed += Math.min(counts, room);
      counts = Math.min(counts, room);
    }
    countsByItem[it.id] = counts;

    // Grading basis.
    if (g && g.basis === "letter" && it.basis === "pf") flag(it.id, "error", "This course doesn't allow pass/fail.");
    if (g && g.basis === "pf" && it.basis === "letter") flag(it.id, "error", "This course is pass/fail only.");

    // Units within the course's range.
    const range = g?.units ?? cat.ats.get(it.code)?.units;
    if (range && (it.units < range[0] || it.units > range[1])) {
      flag(it.id, "error", range[0] === range[1] ? `This course is ${range[0]} units.` : `Choose ${range[0]} to ${range[1]} units.`);
    }

    // Offered that quarter, when the section data covers that year.
    if (g) {
      const covered = slotAcademicYear(it.slot, plan.startYear) === cat.data.year;
      const anySections = Object.keys(g.sections).length > 0;
      const here = g.sections[s.quarter] ?? [];
      if (covered && anySections && here.length === 0) {
        flag(it.id, "warning", `Not offered in ${slotLabel(it.slot, plan.startYear)}. Offered in ${Object.keys(g.sections).join(", ")}.`);
      }
      if (here.length > 1 && !it.section && g.kind !== "core") flag(it.id, "info", "Pick a section to check time conflicts.");
      if (!covered && anySections) flag(it.id, "info", `Schedule based on ${cat.data.year.replace("-", "–")}. Check again when ${slotLabel(it.slot, plan.startYear)} is posted.`);
    } else if (it.where === "ATS") {
      const a = cat.ats.get(it.code);
      if (a && !a.quarters.includes(s.quarter)) flag(it.id, "info", `GSB students took it in ${a.quarters.join(", ")} in 2024–25. Check ExploreCourses.`);
    }

    // Repeats.
    const prev = seen.get(it.code);
    if (prev && !g?.independent) flag(it.id, "warning", `Already in your plan for ${slotShort(prev.slot)}.`);
    seen.set(it.code, it);
  }

  // Quarters.
  const quarters = {} as Record<SlotId, QuarterResult>;
  for (const s of SLOTS) {
    const here = items.filter((i) => i.slot === s.id);
    const units = here.reduce((n, i) => n + i.units, 0);
    const flags: Flag[] = [];
    if (units > RULES.maxLoad) flags.push({ level: "error", text: `${fmt(units)} units is over the ${RULES.maxLoad}-unit limit.` });
    if (!s.summer && units > 0 && units < RULES.minLoad) flags.push({ level: "warning", text: `Under ${RULES.minLoad} units needs the MBA Program's permission.` });
    if (!s.summer && units === 0) flags.push({ level: "warning", text: "No courses yet. Every quarter needs at least 8 units." });
    if (!s.summer && units >= RULES.minLoad && units < RULES.lightLoad) flags.push({ level: "info", text: "A light quarter. 15 units a quarter reaches 90 in six quarters." });
    if (units > RULES.lotteryCap && units <= RULES.maxLoad && s.id !== "A1") flags.push({ level: "info", text: `The lottery stops at ${RULES.lotteryCap} units. Add the rest at open enrollment.` });
    if (s.id === "A1") {
      const coreUnits = here.filter((i) => cat.gsb.get(i.code)?.kind === "core").reduce((n, i) => n + i.units, 0);
      if (coreUnits !== RULES.firstQuarterCore) flags.push({ level: "warning", text: `Autumn of the first year is the ${RULES.firstQuarterCore}-unit core. You have ${fmt(coreUnits)} core units.` });
      if (here.some((i) => cat.gsb.get(i.code)?.kind !== "core")) flags.push({ level: "info", text: "Autumn of the first year is all core. Electives start in Winter." });
    }
    const conflicts: [string, string][] = [];
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const a = resolvedSection(here[i], cat);
        const b = resolvedSection(here[j], cat);
        if (a && b && sectionsOverlap(a, b)) {
          conflicts.push([here[i].id, here[j].id]);
          flag(here[i].id, "error", `Meets at the same time as ${here[j].code}.`);
          flag(here[j].id, "error", `Meets at the same time as ${here[i].code}.`);
        }
      }
    }
    quarters[s.id] = { slot: s.id, units, flags, conflicts };
  }

  // Degree requirements.
  const counted = items.reduce((n, i) => n + countsByItem[i.id], 0);
  const sum = (pred: (i: PlanItem) => boolean) => items.filter(pred).reduce((n, i) => n + countsByItem[i.id], 0);
  const gsbLetter = sum((i) => i.where === "GSB" && i.basis === "letter");
  const ats = sum((i) => i.where === "ATS");
  const pf = sum((i) => i.basis === "pf");
  const enrolled = SLOTS.filter((s) => !s.summer && items.some((i) => i.slot === s.id)).length;

  const year1 = (i: PlanItem) => slotInfo(i.slot).year === 1 && !slotInfo(i.slot).summer;
  const coreDone = CORE_REQUIREMENTS.filter((r) => items.some((i) => year1(i) && cat.gsb.get(i.code)?.core === r));
  const coreMissing = CORE_REQUIREMENTS.filter((r) => !coreDone.includes(r));
  const mfItems = items.filter((i) => year1(i) && i.where === "GSB" && i.basis === "letter" && cat.gsb.get(i.code)?.mf);
  const mfUnits = mfItems.reduce((n, i) => n + countsByItem[i.id], 0);
  const mfCats = [...new Set(mfItems.map((i) => cat.gsb.get(i.code)!.mf!))];
  const mfLater = items.filter((i) => !year1(i) && cat.gsb.get(i.code)?.mf);

  const short = (need: number, have: number) => (have >= need ? "Met" : `${fmt(need - have)} to go`);
  const requirements: RequirementResult[] = [
    {
      id: "total", label: "Total units", required: `${RULES.totalUnits}`, planned: fmt(counted), met: counted >= RULES.totalUnits,
      detail: short(RULES.totalUnits, counted),
    },
    {
      id: "gsb_letter", label: "GSB units for a letter grade", required: `${RULES.gsbLetterUnits}`, planned: fmt(gsbLetter),
      met: gsbLetter >= RULES.gsbLetterUnits, detail: short(RULES.gsbLetterUnits, gsbLetter),
    },
    {
      id: "gsb", label: "Units at the GSB", required: `${RULES.gsbUnits} of the 90`, planned: fmt(counted - ats),
      met: counted - ats >= RULES.gsbUnits,
      detail: `${fmt(ats)} across-the-street units. At most ${RULES.totalUnits - RULES.gsbUnits} count when you plan exactly 90.`,
    },
    {
      id: "letter", label: "Units for a letter grade", required: `${RULES.letterUnits} of the 90`, planned: fmt(counted - pf),
      met: counted - pf >= RULES.letterUnits,
      detail: `${fmt(pf)} pass/fail units. At most ${RULES.totalUnits - RULES.letterUnits} when you plan exactly 90.`,
    },
    {
      id: "quarters", label: "Quarters enrolled", required: `${RULES.quartersEnrolled}, not counting Summer`, planned: String(enrolled),
      met: enrolled >= RULES.quartersEnrolled, detail: short(RULES.quartersEnrolled, enrolled),
    },
    {
      id: "core", label: "Core courses in the first year", required: `${CORE_REQUIREMENTS.length}`, planned: String(coreDone.length),
      met: coreMissing.length === 0, detail: coreMissing.length ? `Missing ${coreMissing.join(", ")}` : "All nine planned",
    },
    {
      id: "mf", label: "Management Foundations", required: `${RULES.mfUnits} units from ${RULES.mfCategories} of 5 categories, first year, letter grade`,
      planned: `${fmt(mfUnits)} units, ${mfCats.length} ${mfCats.length === 1 ? "category" : "categories"}`,
      met: mfUnits >= RULES.mfUnits && mfCats.length >= RULES.mfCategories,
      detail: [
        mfCats.length ? `Covered ${mfCats.join(", ")}` : "None planned yet",
        mfLater.length ? `${mfLater.map((i) => i.code).join(", ")} in the second year won't count here` : "",
      ].filter(Boolean).join(". "),
    },
    {
      id: "ger", label: "Global Experience Requirement", required: `Done before Winter ${slotCalendarYear("W2", plan.startYear)}`,
      planned: plan.ger === "done" ? "Done" : plan.ger === "planned" ? "Planned" : "Not yet", met: plan.ger === "done",
      detail: "A Global Study Trip, STEP or GMIX, or by petition a GSBGEN 390 study, a summer internship or a global elective.",
    },
  ];

  return { counted, requirements, quarters, itemFlags, countsByItem };
}

// ---------- CSV, in the template's Courses-tab column order ----------

export const CSV_COLUMNS = ["Quarter", "Code", "Course", "Area", "Requirement", "Units", "Where", "Basis"] as const;
const LEADERSHIP = new Set(["Managing Groups & Teams", "Organizational Behavior", "Leadership Laboratory", "Leading with Values"]);
const TEMPLATE_QUARTER: Record<SlotId, string> = {
  A1: "Autumn Y1", W1: "Winter Y1", S1: "Spring Y1", U1: "Summer", A2: "Autumn Y2", W2: "Winter Y2", S2: "Spring Y2",
};

// A cell that starts with =, +, -, @, a tab or a carriage return gets a leading
// apostrophe, so a spreadsheet shows it as text instead of running it as a
// formula (SA-38). A cell that already started with apostrophes before one of
// those gets one more, so csvToItems can take exactly one off again.
const FORMULA_START = /^'*[=+\-@\t\r]/;

function csvCell(v: string | number): string {
  let s = String(v);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Undoes csvCell's formula guard on one parsed cell. */
export function unguardCsvCell(s: string): string {
  return s.replace(/^'(?='*[=+\-@\t\r])/, "");
}

export function planToCsv(plan: Plan, cat: Catalog): string {
  const lines = [CSV_COLUMNS.join(",")];
  const order = new Map(SLOTS.map((s, i) => [s.id, i]));
  for (const it of [...plan.items].sort((a, b) => order.get(a.slot)! - order.get(b.slot)!)) {
    const g = cat.gsb.get(it.code);
    const area = it.where === "ATS" ? "Across the street"
      : g?.core ? (LEADERSHIP.has(g.core) ? "Leadership Foundations" : "Analytic Foundations")
      : g?.mf ? "Management Foundations" : "Elective";
    const requirement = g?.core ?? g?.mf ?? "—";
    lines.push([TEMPLATE_QUARTER[it.slot], it.code, it.title, area, requirement, it.units,
      it.where === "ATS" ? "Non-GSB" : "GSB", it.basis === "pf" ? "Pass/Fail" : "Letter"].map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Reads a CSV exported here or from the template's Courses tab. Unknown rows are reported, never guessed. */
export function csvToItems(text: string, cat: Catalog): { items: PlanItem[]; skipped: string[] } {
  const rows = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => parseCsvLine(l).map(unguardCsvCell));
  const header = rows.shift()?.map((h) => h.trim()) ?? [];
  const col = (name: string) => header.indexOf(name);
  const slotOf = Object.fromEntries(Object.entries(TEMPLATE_QUARTER).map(([k, v]) => [v, k as SlotId]));
  const items: PlanItem[] = [];
  const skipped: string[] = [];
  if (col("Quarter") < 0 || col("Code") < 0) return { items, skipped: ["The file needs Quarter and Code columns."] };
  for (const r of rows) {
    const code = r[col("Code")]?.trim().toUpperCase().replace(/\s+/g, " ");
    const slot = slotOf[r[col("Quarter")]?.trim()];
    if (!code || !slot) { if (code || r[col("Quarter")]) skipped.push(r.join(", ")); continue; }
    const base = itemFromCourse(code, slot, cat);
    const where: Where = r[col("Where")]?.trim() === "Non-GSB" ? "ATS" : "GSB";
    const units = Number(r[col("Units")]);
    const item: PlanItem = base ?? {
      id: newId(), slot, code, title: r[col("Course")]?.trim() || code, units: 3, where, basis: "letter", section: null,
    };
    if (Number.isFinite(units) && units > 0) item.units = units;
    const b = r[col("Basis")]?.trim();
    if (b === "Pass/Fail") item.basis = "pf";
    else if (b === "Letter") item.basis = "letter";
    items.push(item);
  }
  return { items, skipped };
}

// ---------- Storage (this browser only) ----------

export const STORAGE_KEY = "gso.academics.plan.v1";
// Course pages drop {code, slot} here, and the planner adds them on its next load.
export const INBOX_KEY = "gso.academics.plan.inbox.v1";

/**
 * The localStorage keys for one student's plan and inbox. Each student gets
 * their own keys, so on a shared computer the next student who signs in never
 * sees the previous student's plan, even if that student never signed out
 * (SA-37).
 */
export function planStorageKeys(userId: number): { plan: string; inbox: string } {
  return { plan: `${STORAGE_KEY}.user-${userId}`, inbox: `${INBOX_KEY}.user-${userId}` };
}

/** Keys from before plans were stored per student. Their owner is unknown, so the planner deletes them. */
export const UNSCOPED_KEYS = [STORAGE_KEY, INBOX_KEY] as const;

export function parseInbox(raw: string | null): { code: string; slot: SlotId }[] {
  if (!raw) return [];
  try {
    const slots = new Set<string>(SLOTS.map((s) => s.id));
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x) => typeof x?.code === "string" && slots.has(x?.slot)) : [];
  } catch {
    return [];
  }
}

export function parseStoredPlan(raw: string | null): Plan | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (p?.version !== 1 || !Array.isArray(p.items)) return null;
    const slots = new Set(SLOTS.map((s) => s.id));
    const items = (p.items as PlanItem[]).filter(
      (i) => i && typeof i.code === "string" && slots.has(i.slot) && typeof i.units === "number",
    );
    return {
      version: 1,
      startYear: Number.isInteger(p.startYear) ? p.startYear : 2026,
      ger: ["not_yet", "planned", "done"].includes(p.ger) ? p.ger : "not_yet",
      items,
    };
  } catch {
    return null;
  }
}
