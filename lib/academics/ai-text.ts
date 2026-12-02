// Guards for the AI-written course text (security audit SA-40): the comment
// summaries (scripts/academics/summarize_comments.py) and the syllabus facts
// (summarize_syllabi.py). Their sources, student comments and syllabi, are
// untrusted, so a source could try to make the model write a link, an image or
// HTML that sends data to someone else's server when the page renders it.
//
// The pages render this text as plain React text, never as HTML or Markdown,
// and the Content-Security-Policy only lets images load from this site and our
// Vercel Blob store (lib/csp.ts). These checks are a third layer:
//
// - unsafeTextReasons() says why a string isn't plain prose: a URL, a
//   javascript: or data: URL, Markdown image or link syntax, an HTML tag or
//   entity, CSS url() or @import, or an email address or phone number.
// - cleanInsights() and cleanSyllabus() check a whole row's shape (enums,
//   numbers, lists of strings), strip those patterns from every string, and
//   list what they found. The loader (load.ts) refuses a flagged row; the
//   course page query (queries.ts) cleans every row again as it reads it.
//
// The Python side has the same patterns (scripts/academics/output_safety.py),
// and both test suites run the same attack strings
// (tests/academics/fixtures/ai-output-attacks.json).

import type { Insights, PropertyStatus, Syllabus } from './types.ts';

/** Each pattern a model's output must never contain, with the reason a flag gives. */
const UNSAFE: [reason: string, pattern: RegExp][] = [
  ['Markdown image', /!\[[^\]]*\]\s*[([]/],
  ['Markdown link', /\[[^\]]*\]\s*\([^)]*\)|^\s*\[[^\]]+\]:\s*\S/m],
  ['URL', /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.[a-z0-9-]+\.[a-z]|(?:^|[\s("'=])\/\/[a-z0-9-]+\.[a-z]/i],
  ['script URL', /\b(?:javascript|vbscript|livescript)\s*:/i],
  ['data URL', /\bdata:\s*[a-z]+\/[a-z0-9.+-]+/i],
  ['HTML tag', /<\s*\/?\s*[a-z][a-z0-9-]*(?:[\s/>]|$)|<!--|<!\[cdata\[/i],
  ['HTML entity', /&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,30});/i],
  ['CSS url()', /\b(?:url|image-set)\s*\(/i],
  ['CSS @import', /@import\b/i],
  ['email address', /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/i],
  ['phone number', /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/],
];

/** Why `text` isn't plain prose, or an empty list if it is. */
export function unsafeTextReasons(text: string): string[] {
  return UNSAFE.filter(([, pattern]) => pattern.test(text)).map(([reason]) => reason);
}

/** Strip order matters: images before links, links before bare URLs. */
const STRIP: [RegExp, string][] = [
  [/!\[[^\]]*\]\s*(?:\([^)]*\)?|\[[^\]]*\]?)/g, ''],
  [/\[([^\]]*)\]\s*\([^)]*\)?/g, '$1'],
  [/^\s*\[[^\]]+\]:\s*\S.*$/gm, ''],
  [/<!--[\s\S]*?(?:-->|$)/g, ''],
  [/<\s*\/?\s*[a-z][^>]*(?:>|$)/gi, ''],
  [/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,30});/gi, ''],
  [/\b(?:url|image-set)\s*\([^)]*\)?/gi, ''],
  [/@import\b\s*\S*/gi, ''],
  [/\b(?:javascript|vbscript|livescript)\s*:\S*/gi, ''],
  [/\bdata:\s*[a-z]+\/[a-z0-9.+-]+\S*/gi, ''],
  [/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, ''],
  [/\bwww\.[a-z0-9-]+\.\S*/gi, ''],
  [/(^|[\s("'=])\/\/[a-z0-9-]+\.\S*/gi, '$1'],
  [/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi, ''],
  [/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, ''],
];

/** `text` with every unsafe pattern removed and the spacing tidied. Safe to render as plain text. */
export function toPlainText(text: string): string {
  let out = text;
  // A second pass catches a pattern the first pass's removals put back together.
  for (let pass = 0; pass < 3 && unsafeTextReasons(out).length; pass++) {
    for (const [pattern, replacement] of STRIP) out = out.replace(pattern, replacement);
  }
  // Last resort: whatever still matches loses its < ( : characters, so it can't be markup or a URL.
  if (unsafeTextReasons(out).length) out = out.replace(/[<>()[\]:@&]/g, ' ');
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').trim();
}

/** The result of checking one AI-written row. */
export interface Cleaned<T> {
  /** The row with every string made plain text, or null if its shape is wrong. */
  value: T | null;
  /** One line per problem, e.g. "summary: URL". Empty for a clean row. */
  flags: string[];
}

type Json = unknown;
const isObject = (v: Json): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Collects flags and makes strings plain as a row is rebuilt from the fields we know. */
class Checker {
  flags: string[] = [];
  bad = false;

  text(v: Json, path: string): string {
    if (typeof v !== 'string') {
      this.shape(path, 'is not text');
      return '';
    }
    const reasons = unsafeTextReasons(v);
    if (reasons.length === 0) return v;
    this.flags.push(`${path}: ${reasons.join(', ')}`);
    return toPlainText(v);
  }

  texts(v: Json, path: string): string[] {
    if (!Array.isArray(v)) {
      this.shape(path, 'is not a list');
      return [];
    }
    return v.map((s, i) => this.text(s, `${path}[${i}]`));
  }

  oneOf<T extends string>(v: Json, allowed: readonly T[], path: string): T {
    if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
    this.shape(path, `is not one of ${allowed.join(', ')}`);
    return allowed[allowed.length - 1];
  }

  number(v: Json, path: string): number | null {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    this.shape(path, 'is not a number');
    return null;
  }

  list<T>(v: Json, path: string, item: (x: Record<string, Json>, p: string) => T): T[] {
    if (!Array.isArray(v)) {
      this.shape(path, 'is not a list');
      return [];
    }
    return v.flatMap((x, i) => {
      if (isObject(x)) return [item(x, `${path}[${i}]`)];
      this.shape(`${path}[${i}]`, 'is not an object');
      return [];
    });
  }

  object(v: Json, path: string): Record<string, Json> {
    if (isObject(v)) return v;
    this.shape(path, 'is not an object');
    return {};
  }

  shape(path: string, problem: string) {
    this.bad = true;
    this.flags.push(`${path}: ${problem}`);
  }
}

const STATUS = ['yes', 'no', 'mixed', 'unclear'] as const satisfies readonly PropertyStatus[];
const LEVEL = ['light', 'moderate', 'heavy', 'unclear'] as const;
const SENTIMENT = ['positive', 'negative', 'mixed'] as const;
const PREVALENCE = ['most', 'many', 'some', 'few'] as const;
const YES_NO = ['yes', 'no', 'unclear'] as const;
const AI_STANCE = ['allowed', 'limited', 'prohibited', 'unclear'] as const;

/** `_meta` comes from our own scripts, not the model, but it's rendered too, so its text is checked the same way. */
function meta(c: Checker, v: Json): Record<string, Json> | undefined {
  if (!isObject(v)) return undefined;
  const out: Record<string, Json> = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'string') out[k] = c.text(x, `_meta.${k}`);
    else if (Array.isArray(x)) out[k] = x.map((s, i) => (typeof s === 'string' ? c.text(s, `_meta.${k}[${i}]`) : s));
    else if (typeof x === 'number' || typeof x === 'boolean' || x === null) out[k] = x;
  }
  return out;
}

/** A comment summary (summarize_comments.py SCHEMA), checked and made plain text. */
export function cleanInsights(raw: Json): Cleaned<Insights> {
  const c = new Checker();
  if (!isObject(raw)) return { value: null, flags: ['insights: is not an object'] };
  const workload = c.object(raw.workload, 'workload');
  const value: Insights = {
    summary: c.text(raw.summary, 'summary'),
    key_insights: c.texts(raw.key_insights, 'key_insights'),
    pros: c.texts(raw.pros, 'pros'),
    cons: c.texts(raw.cons, 'cons'),
    best_for: c.text(raw.best_for, 'best_for'),
    tips: c.texts(raw.tips, 'tips'),
    workload: { level: c.oneOf(workload.level, LEVEL, 'workload.level'), note: c.text(workload.note, 'workload.note') },
    properties: c.list(raw.properties, 'properties', (p, path) => ({
      id: c.text(p.id, `${path}.id`),
      status: c.oneOf(p.status, STATUS, `${path}.status`),
      evidence: c.text(p.evidence, `${path}.evidence`),
    })),
    themes: c.list(raw.themes, 'themes', (t, path) => ({
      label: c.text(t.label, `${path}.label`),
      sentiment: c.oneOf(t.sentiment, SENTIMENT, `${path}.sentiment`),
      prevalence: c.oneOf(t.prevalence, PREVALENCE, `${path}.prevalence`),
    })),
    instructor_notes: c.list(raw.instructor_notes, 'instructor_notes', (n, path) => ({
      instructor: c.text(n.instructor, `${path}.instructor`),
      note: c.text(n.note, `${path}.note`),
    })),
  };
  const m = meta(c, raw._meta);
  if (m) value._meta = m as unknown as Insights['_meta'];
  return { value: c.bad ? null : value, flags: c.flags };
}

/** A syllabus's facts (summarize_syllabi.py SCHEMA), checked and made plain text. */
export function cleanSyllabus(raw: Json): Cleaned<Syllabus> {
  const c = new Checker();
  if (!isObject(raw)) return { value: null, flags: ['syllabus: is not an object'] };
  const cold = c.object(raw.cold_calling, 'cold_calling');
  const ai = c.object(raw.ai_policy, 'ai_policy');
  const value: Syllabus = {
    summary: c.text(raw.summary, 'summary'),
    grading: c.list(raw.grading, 'grading', (g, path) => ({
      component: c.text(g.component, `${path}.component`),
      weight_pct: c.number(g.weight_pct, `${path}.weight_pct`),
    })),
    final_exam: c.oneOf(raw.final_exam, YES_NO, 'final_exam'),
    midterm: c.oneOf(raw.midterm, YES_NO, 'midterm'),
    exam_notes: c.text(raw.exam_notes, 'exam_notes'),
    assignments: c.list(raw.assignments, 'assignments', (a, path) => ({
      name: c.text(a.name, `${path}.name`),
      group: typeof a.group === 'boolean' ? a.group : (c.shape(`${path}.group`, 'is not true or false'), false),
      weight_pct: c.number(a.weight_pct, `${path}.weight_pct`),
    })),
    group_work: c.oneOf(raw.group_work, YES_NO, 'group_work'),
    participation_pct: c.number(raw.participation_pct, 'participation_pct'),
    cold_calling: { status: c.oneOf(cold.status, YES_NO, 'cold_calling.status'), note: c.text(cold.note, 'cold_calling.note') },
    attendance_policy: c.text(raw.attendance_policy, 'attendance_policy'),
    ai_policy: { stance: c.oneOf(ai.stance, AI_STANCE, 'ai_policy.stance'), note: c.text(ai.note, 'ai_policy.note') },
    laptop_policy: c.text(raw.laptop_policy, 'laptop_policy'),
    reading_load: c.oneOf(raw.reading_load, LEVEL, 'reading_load'),
    prep_note: c.text(raw.prep_note, 'prep_note'),
    sessions: c.list(raw.sessions, 'sessions', (s, path) => ({
      label: c.text(s.label, `${path}.label`),
      topic: c.text(s.topic, `${path}.topic`),
    })),
    learning_goals: c.texts(raw.learning_goals, 'learning_goals'),
  };
  const m = meta(c, raw._meta);
  if (m) value._meta = m as unknown as Syllabus['_meta'];
  return { value: c.bad ? null : value, flags: c.flags };
}
