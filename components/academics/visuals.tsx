// Small, dependency-free visual building blocks for Academics.
// Colors come only from design tokens; every value is also shown as text.
import type { Insights, OfficialProperties, PropertyStatus, Ratings, Signal, Syllabus } from "@/lib/academics/types";

const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
);
const Cross = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
);
const Half = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 12h14" /></svg>
);
const Question = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01" /></svg>
);

/** Circular 0-5 score with the number in the middle. */
export function ScoreRing({ value, size = 64, label }: { value: number | null; size?: number; label: string }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value / 5));
  return (
    <div className="ring" style={{ width: size, height: size }} role="img"
      aria-label={value === null ? `${label}: no ratings yet` : `${label}: ${value.toFixed(1)} out of 5`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <title>{value === null ? "No ratings yet" : `${label}: ${value.toFixed(1)} / 5`}</title>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-sunken)" strokeWidth={stroke} />
        {value !== null && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--rating)" strokeWidth={stroke}
            strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
      </svg>
      <span className="ring__value" style={{ fontSize: size >= 96 ? 28 : 18 }}>{value === null ? "–" : value.toFixed(1)}</span>
    </div>
  );
}

/** Content / Teaching / Learning as three thin bars. */
export function DimBars({ rating }: { rating: Ratings }) {
  const rows: [string, number | null][] = [["Content", rating.content], ["Teaching", rating.teaching], ["Learning", rating.learning]];
  return (
    <div className="dims">
      {rows.map(([k, v]) => (
        <div className="dim" key={k} title={v === null ? `${k}: no ratings` : `${k}: ${v.toFixed(2)} / 5`}>
          <span>{k}</span>
          <div className="dim__track"><div className="dim__fill" style={{ width: `${v === null ? 0 : (v / 5) * 100}%` }} /></div>
          <span className="dim__value">{v === null ? "–" : v.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}

/** Share of responses at each score 1-5. */
export function Distribution({ pcts, label }: { pcts: number[]; label: string }) {
  const max = Math.max(1, ...pcts);
  return (
    <div role="img" aria-label={`${label} score distribution: ${pcts.map((p, i) => `${i + 1}: ${p}%`).join(", ")}`}>
      <div className="dist">
        {pcts.map((p, i) => (
          <div key={i} className="dist__bar" style={{ height: `${(p / max) * 100}%` }} title={`${i + 1} of 5: ${p}% of responses`} />
        ))}
      </div>
      <div className="dist__axis" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}</div>
    </div>
  );
}

/** Percent of comments that mention each signal. */
export function SignalBars({ signals, total }: { signals: Signal[]; total: number }) {
  const max = Math.max(0.01, ...signals.map((s) => s.share));
  return (
    <div className="hbars">
      {signals.map((s) => {
        const n = s.mentions + s.negations;
        const pct = Math.round(s.share * 100);
        return (
          <div className="hbar" key={s.id}
            title={`${s.label}: ${n} of ${total} comments${s.negations ? ` (${s.negations} say there is none)` : ""}`}>
            <span>{s.label}</span>
            <div className="hbar__track"><div className="hbar__fill" style={{ width: `${(s.share / max) * 100}%` }} /></div>
            <span className="hbar__value">{pct}%</span>
          </div>
        );
      })}
    </div>
  );
}

type Tile = { name: string; status: PropertyStatus; value: string; source: string; why?: string };

const ICON: Record<PropertyStatus, () => React.JSX.Element> = { yes: Check, no: Cross, mixed: Half, unclear: Question };

function yesNo(v: boolean | null | undefined): PropertyStatus {
  return v === true ? "yes" : v === false ? "no" : "unclear";
}

const SOURCE = { official: "Registrar", syllabus: "Syllabus", students: "Student comments" } as const;

/**
 * The "works like properties" grid. Each tile uses the most authoritative source
 * that answers it: the registrar's official data, then the syllabus, then what
 * students say in their comments (AI summary, or a keyword count as fallback).
 */
export function PropertyTiles({ official, syllabus, insights, signals }: {
  official: OfficialProperties | null; syllabus: Syllabus | null; insights: Insights | null; signals: Signal[];
}) {
  const ai = Object.fromEntries((insights?.properties ?? []).map((p) => [p.id, p]));
  const sig = Object.fromEntries(signals.map((s) => [s.id, s]));
  const label = (s: PropertyStatus) => ({ yes: "Yes", no: "No", mixed: "Mixed", unclear: "Unclear" })[s];
  const students = (id: string, signalId = id): Omit<Tile, "name" | "value"> => {
    if (ai[id]) return { status: ai[id].status, source: SOURCE.students, why: ai[id].evidence };
    const s = sig[signalId];
    if (!s) return { status: "unclear", source: "Not mentioned by students" };
    if (s.negations > s.mentions) return { status: "no", source: `${s.negations} comments say there is none` };
    return { status: "yes", source: `Mentioned in ${s.mentions} comments` };
  };
  const fromSyllabus = (v: "yes" | "no" | "unclear" | undefined, why?: string): Omit<Tile, "name" | "value"> | null =>
    v && v !== "unclear" ? { status: v, source: SOURCE.syllabus, why } : null;
  const tile = (name: string, t: Omit<Tile, "name" | "value">, value?: string): Tile => ({ name, value: value ?? label(t.status), ...t });

  // The headline is always a plain Yes or No; the Registrar's own wording
  // ("In-person Midterm and Final", "8 Group 8 Individual Projects/Papers") is
  // the detail line under it (user test, issue #107).
  const registrarDetail = (...parts: (string | null | undefined)[]) =>
    parts.filter((p): p is string => !!p && !/determined/i.test(p)).join(". ") || undefined;
  const finalExam: Tile = official?.final_exam != null
    ? tile("FINAL EXAM", { status: yesNo(official.final_exam), source: SOURCE.official,
        why: registrarDetail(official.exam, official.grading_breakdown) })
    : tile("FINAL EXAM", fromSyllabus(syllabus?.final_exam, syllabus?.exam_notes) ?? students("final_exam"));
  const group: Tile = official?.group_project != null
    ? tile("GROUP PROJECT", { status: yesNo(official.group_project), source: SOURCE.official, why: registrarDetail(official.projects) })
    : tile("GROUP PROJECT", fromSyllabus(syllabus?.group_work) ?? students("group_projects"));
  const cold = tile("COLD CALLING", fromSyllabus(syllabus?.cold_calling.status, syllabus?.cold_calling.note) ?? students("cold_calling"));
  const part = official?.participation_pct ?? syllabus?.participation_pct ?? null;
  const participation: Tile = part != null
    ? tile("PARTICIPATION", { status: part >= 40 ? "yes" : "mixed", source: official?.participation_pct != null ? SOURCE.official : SOURCE.syllabus }, `${part}% of grade`)
    : tile("PARTICIPATION", { status: "unclear", source: "Not listed" });
  const aiStance = syllabus?.ai_policy.stance;
  const aiTools: Tile = aiStance && aiStance !== "unclear"
    ? tile("AI TOOLS", { status: aiStance === "allowed" ? "yes" : aiStance === "limited" ? "mixed" : "no", source: SOURCE.syllabus, why: syllabus?.ai_policy.note },
        { allowed: "Allowed", limited: "Limited", prohibited: "Not allowed" }[aiStance])
    : tile("AI TOOLS", { status: "unclear", source: syllabus ? "Syllabus doesn't say" : "No syllabus" }, "Unclear");

  const midterm: Tile = official?.midterm != null
    ? tile("MIDTERM", { status: yesNo(official.midterm), source: SOURCE.official, why: registrarDetail(official.exam) })
    : tile("MIDTERM", fromSyllabus(syllabus?.midterm, syllabus?.exam_notes) ?? students("midterm"));
  const wl = insights?.workload;
  const workload: Tile = wl && wl.level !== "unclear"
    ? tile("WORKLOAD", { status: wl.level === "light" ? "yes" : wl.level === "moderate" ? "mixed" : "no", source: SOURCE.students, why: wl.note },
        { light: "Light", moderate: "Moderate", heavy: "Heavy" }[wl.level])
    : tile("WORKLOAD", { status: "unclear", source: insights ? SOURCE.students : "No comments yet" }, "Unclear");
  const rl = syllabus?.reading_load;
  const reading: Tile = rl && rl !== "unclear"
    ? tile("READING LOAD", { status: rl === "light" ? "yes" : rl === "moderate" ? "mixed" : "no", source: SOURCE.syllabus, why: syllabus?.prep_note || undefined },
        { light: "Light", moderate: "Moderate", heavy: "Heavy" }[rl])
    : (() => { const t = students("heavy_reading", "readings");
        return tile("READING LOAD", t, { yes: "Heavy", no: "Not heavy", mixed: "Mixed", unclear: "Unclear" }[t.status]); })();

  const tiles: Tile[] = [
    finalExam, midterm, group, participation, cold, workload, reading,
    tile("CASE METHOD", students("case_method", "cases")),
    tile("GUEST SPEAKERS", students("guest_speakers")),
    tile("QUANTITATIVE", students("quantitative")),
    aiTools,
    tile("ATTENDANCE", official?.attendance_mandatory
      ? { status: "yes", source: SOURCE.official, why: syllabus?.attendance_policy || undefined }
      : syllabus?.attendance_policy ? { status: "mixed", source: SOURCE.syllabus, why: syllabus.attendance_policy }
      : { status: "unclear", source: "Not listed" },
      official?.attendance_mandatory ? "Mandatory" : syllabus?.attendance_policy ? "See policy" : "Not stated"),
  ];
  return (
    <div className="props">
      {tiles.map((t) => {
        const Icon = ICON[t.status];
        return (
          <div key={t.name} className={`prop prop--${t.status}`} title={t.why ? `${t.source}: ${t.why}` : t.source}>
            <span className="prop__name">{t.name}</span>
            <span className="prop__value"><Icon />{t.value}</span>
            {t.why && <span className="prop__why">{t.why}</span>}
            {/* The source sits quietly at the bottom of the tile. */}
            <span className="prop__src">{t.source}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Grade components as single-hue bars (weights in percent). */
export function GradingBars({ grading }: { grading: Syllabus["grading"] }) {
  const rows = grading.filter((g) => g.weight_pct != null) as { component: string; weight_pct: number }[];
  const unweighted = grading.filter((g) => g.weight_pct == null);
  if (rows.length === 0) {
    if (unweighted.length === 0) return <p className="small muted" style={{ margin: 0 }}>The syllabus doesn&apos;t describe grading.</p>;
    return (
      <div className="stack" style={{ gap: 6 }}>
        <p className="small muted" style={{ margin: 0 }}>The syllabus lists these without fixed weights:</p>
        <ul className="list small">{unweighted.map((g) => <li key={g.component}>{g.component}</li>)}</ul>
      </div>
    );
  }
  const max = Math.max(...rows.map((r) => r.weight_pct));
  return (
    <div className="hbars">
      {rows.map((g) => (
        <div className="hbar" key={g.component} title={`${g.component}: ${g.weight_pct}% of the grade`}>
          <span>{g.component}</span>
          <div className="hbar__track"><div className="hbar__fill" style={{ width: `${(g.weight_pct / max) * 100}%`, background: "var(--ink)" }} /></div>
          <span className="hbar__value">{g.weight_pct}%</span>
        </div>
      ))}
    </div>
  );
}

export function Themes({ themes }: { themes: Insights["themes"] }) {
  const word = { positive: "Positive", negative: "Negative", mixed: "Mixed" } as const;
  return (
    <div className="themes">
      {themes.map((t) => (
        <span key={t.label} className={`theme theme--${t.sentiment} theme--${t.prevalence}`}>
          <span className="theme__dot" aria-hidden="true" />
          {t.label}
          <span className="theme__weight">{word[t.sentiment]} · {t.prevalence}</span>
        </span>
      ))}
    </div>
  );
}

/** Workload as a word with three small dots beside it, set like the text around it. */
export function WorkloadMeter({ level }: { level: Insights["workload"]["level"] }) {
  const n = { light: 1, moderate: 2, heavy: 3, unclear: 0 }[level];
  const word = { light: "Light", moderate: "Moderate", heavy: "Heavy", unclear: "Not clear from the comments" }[level];
  return (
    <p className="workload">
      {n > 0 && (
        <span className="workload__dots" aria-hidden="true">
          {[1, 2, 3].map((i) => <span key={i} className={i <= n ? "is-on" : undefined} />)}
        </span>
      )}
      <strong>{word}</strong>
    </p>
  );
}
