// SA-40: AI-written course text can't make the browser fetch an outside URL.
//
// Feeds poisoned summaries (Markdown images and links, <img>, javascript: and
// data: URLs, CSS url(), entity-encoded tags, emails, phone numbers) through
// the guards in lib/academics/ai-text.ts, and renders the real Academics
// components with them to check nothing external ends up in the markup. The
// attack strings are shared with the Python tests
// (scripts/academics/tests/test_output_safety.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { cleanInsights, cleanSyllabus, toPlainText, unsafeTextReasons } from '../../lib/academics/ai-text.ts';
import type { Insights, Syllabus } from '../../lib/academics/types.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'tests/academics/fixtures/ai-output-attacks.json'), 'utf8')) as {
  attacks: { name: string; text: string }[];
  benign: string[];
};
const ATTACKS = fixture.attacks;

/** Markup that would make a browser fetch something, or run script, when the HTML is parsed. */
function externalRefs(html: string): string[] {
  const found: string[] = [];
  // Inline <svg> is fine: the components draw their icons with it, and it fetches nothing without <image> or <use href>.
  if (/<(?:img|image|use|script|iframe|frame|link|style|object|embed|video|audio|source|track|input)\b/i.test(html)) found.push('fetching element');
  if (/\s(?:src|srcset|href|xlink:href|poster|background|action|formaction)\s*=/i.test(html)) found.push('URL attribute');
  if (/\son[a-z]+\s*=/i.test(html)) found.push('event handler attribute');
  if (/style="[^"]*url\s*\(/i.test(html)) found.push('CSS url() in a style attribute');
  return found;
}

test('every attack string is flagged', () => {
  for (const { name, text } of ATTACKS) {
    assert.ok(unsafeTextReasons(text).length > 0, `not flagged: ${name}`);
  }
});

test('cleaning an attack leaves plain text with no attacker host', () => {
  for (const { name, text } of ATTACKS) {
    const clean = toPlainText(text);
    assert.deepEqual(unsafeTextReasons(clean), [], `${name}: still unsafe after cleaning: ${clean}`);
    assert.doesNotMatch(clean, /attacker|https?:|javascript:|<\s*[a-z]|url\s*\(/i, `${name}: ${clean}`);
  }
});

test('cleaning keeps the words of a Markdown or HTML link and drops the target', () => {
  assert.equal(toPlainText('See [the full notes](https://attacker.example/?q=x) for more.'), 'See the full notes for more.');
  assert.equal(toPlainText('<a href="javascript:fetch(1)">notes</a>'), 'notes');
  assert.equal(toPlainText('Email ta.smith@stanford.edu for extensions.'), 'Email for extensions.');
});

test('ordinary course prose passes untouched', () => {
  for (const text of fixture.benign) {
    assert.deepEqual(unsafeTextReasons(text), [], text);
    assert.equal(toPlainText(text), text);
  }
});

// A summary and a syllabus with an attack in every text field.
function poisonedInsights(): Record<string, unknown> {
  let i = 0;
  const next = () => ATTACKS[i++ % ATTACKS.length].text;
  return {
    summary: next(), key_insights: [next(), next(), next()], pros: [next()], cons: [next()], best_for: next(),
    tips: [next()], workload: { level: 'heavy', note: next() },
    properties: [
      { id: 'final_exam', status: 'yes', evidence: next() },
      { id: 'cold_calling', status: 'mixed', evidence: next() },
      { id: 'group_projects', status: 'no', evidence: next() },
      { id: 'midterm', status: 'unclear', evidence: next() },
    ],
    themes: [{ label: next(), sentiment: 'positive', prevalence: 'most' }],
    instructor_notes: [{ instructor: next(), note: next() }],
    _meta: { model: 'opus', comments: 12, terms: [next()] },
  };
}

function poisonedSyllabus(): Record<string, unknown> {
  let i = 7;
  const next = () => ATTACKS[i++ % ATTACKS.length].text;
  return {
    summary: next(), grading: [{ component: next(), weight_pct: 40 }, { component: next(), weight_pct: 60 }],
    final_exam: 'yes', midterm: 'no', exam_notes: next(),
    assignments: [{ name: next(), group: true, weight_pct: 20 }], group_work: 'yes', participation_pct: 20,
    cold_calling: { status: 'yes', note: next() }, attendance_policy: next(),
    ai_policy: { stance: 'limited', note: next() }, laptop_policy: next(), reading_load: 'heavy', prep_note: next(),
    sessions: [{ label: next(), topic: next() }], learning_goals: [next()],
    _meta: { model: 'opus', term: 'Winter 2026-2027', instructors: next(), pages: 3, source: next(), truncated: false },
  };
}

function allStrings(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(allStrings);
  if (v && typeof v === 'object') return Object.values(v).flatMap(allStrings);
  return [];
}

test('cleanInsights flags every poisoned field and returns only plain text', () => {
  const raw = poisonedInsights();
  const { value, flags } = cleanInsights(raw);
  assert.ok(value);
  const poisoned = allStrings(raw).filter((s) => unsafeTextReasons(s).length > 0);
  assert.ok(poisoned.length >= 15);
  assert.equal(flags.length, poisoned.length, 'one flag per poisoned string');
  for (const s of allStrings(value)) assert.deepEqual(unsafeTextReasons(s), [], s);
  assert.doesNotMatch(JSON.stringify(value), /attacker/i);
});

test('cleanSyllabus flags every poisoned field and returns only plain text', () => {
  const { value, flags } = cleanSyllabus(poisonedSyllabus());
  assert.ok(value);
  assert.ok(flags.length >= 15, `${flags.length} flags`);
  for (const s of allStrings(value)) assert.deepEqual(unsafeTextReasons(s), [], s);
  assert.doesNotMatch(JSON.stringify(value), /attacker/i);
});

test('a row with a value outside its enum or a string for a number is refused', () => {
  const insights = { ...poisonedInsights(), themes: [{ label: 'x', sentiment: 'positive" style="background:url(//attacker.example)', prevalence: 'most' }] };
  assert.equal(cleanInsights(insights).value, null);
  const syllabus = { ...poisonedSyllabus(), grading: [{ component: 'Final', weight_pct: '10%;background:url(//attacker.example)' }] };
  assert.equal(cleanSyllabus(syllabus).value, null);
  assert.equal(cleanInsights('<img src=//attacker.example>').value, null);
});

test('every committed AI summary and syllabus is already plain text, and cleaning leaves it unchanged', () => {
  const dir = path.join(ROOT, 'prototype/data/academics/courses');
  let checked = 0;
  for (const name of readdirSync(dir)) {
    const course = JSON.parse(readFileSync(path.join(dir, name), 'utf8'));
    for (const [kind, raw, clean] of [
      ['insights', course.insights, cleanInsights], ['syllabus', course.syllabus, cleanSyllabus],
    ] as const) {
      if (!raw) continue;
      const { value, flags } = clean(raw);
      assert.deepEqual(flags, [], `${name} ${kind}`);
      assert.deepEqual(value, raw, `${name} ${kind} changed when cleaned`);
      checked++;
    }
  }
  assert.ok(checked > 300, `only ${checked} rows checked`);
});

// ---------- rendering ----------

/** components/academics/visuals.tsx compiled with the SWC that ships with Next.js, then imported. */
async function loadVisuals() {
  const require = createRequire(import.meta.url);
  const swc = require('next/dist/build/swc');
  await swc.loadBindings?.();
  const file = path.join(ROOT, 'components/academics/visuals.tsx');
  const { code } = await swc.transform(readFileSync(file, 'utf8'), {
    filename: file,
    jsc: { parser: { syntax: 'typescript', tsx: true }, transform: { react: { runtime: 'automatic' } }, target: 'es2022' },
    module: { type: 'es6' },
  });
  const jsxRuntime = pathToFileURL(require.resolve('react/jsx-runtime')).href;
  const source = code.replace(/(["'])react\/jsx-runtime\1/g, JSON.stringify(jsxRuntime));
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`) as Promise<
    Record<string, ComponentType<Record<string, unknown>>>
  >;
}

test('the Academics components render poisoned text as text, before and after cleaning', async () => {
  const { PropertyTiles, Themes, GradingBars } = await loadVisuals();
  const raw = { insights: poisonedInsights() as unknown as Insights, syllabus: poisonedSyllabus() as unknown as Syllabus };
  const cleaned = { insights: cleanInsights(raw.insights).value!, syllabus: cleanSyllabus(raw.syllabus).value! };
  for (const [label, { insights, syllabus }] of [['raw', raw], ['cleaned', cleaned]] as const) {
    const html = [
      renderToStaticMarkup(createElement(PropertyTiles, { official: null, syllabus, insights, signals: [] })),
      renderToStaticMarkup(createElement(Themes, { themes: insights.themes })),
      renderToStaticMarkup(createElement(GradingBars, { grading: syllabus.grading })),
    ].join('\n');
    assert.ok(html.length > 500, `${label}: rendered too little`);
    assert.deepEqual(externalRefs(html), [], `${label}: ${html.slice(0, 400)}`);
    if (label === 'cleaned') assert.doesNotMatch(html, /attacker/i);
  }
});

test('Academics pages and components never render HTML or Markdown from data', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(name)) files.push(p);
    }
  };
  for (const dir of ['app/academics', 'components/academics', 'lib/academics']) walk(path.join(ROOT, dir));
  assert.ok(files.length > 20);
  const banned = /dangerouslySetInnerHTML|\.innerHTML\b|insertAdjacentHTML|react-markdown|\bmarked\b\s*\(|markdown-it|\bremark\b|\brehype\b/;
  for (const f of files) assert.doesNotMatch(readFileSync(f, 'utf8'), banned, path.relative(ROOT, f));
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  assert.deepEqual(deps.filter((d) => /markdown|marked|remark|rehype|mdx|html-react-parser|sanitize-html|dompurify/i.test(d)), []);
});
