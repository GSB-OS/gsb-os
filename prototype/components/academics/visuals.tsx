// Small, dependency-free visual building blocks for Academics.
// Colors come only from design tokens; every value is also shown as text.
import type { Insights, OfficialProperties, PropertyStatus, Ratings, Signal } from "@/lib/academics/types";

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

type Tile = { name: string; status: PropertyStatus; value: string; source: string };

const ICON: Record<PropertyStatus, () => React.JSX.Element> = { yes: Check, no: Cross, mixed: Half, unclear: Question };

function yesNo(v: boolean | null | undefined): PropertyStatus {
  return v === true ? "yes" : v === false ? "no" : "unclear";
}

/** The "works like properties" grid: official facts first, then what students report. */
export function PropertyTiles({ official, insights, signals }: {
  official: OfficialProperties | null; insights: Insights | null; signals: Signal[];
}) {
  const ai = Object.fromEntries((insights?.properties ?? []).map((p) => [p.id, p]));
  const sig = Object.fromEntries(signals.map((s) => [s.id, s]));
  const fromStudents = (id: string, signalId = id): { status: PropertyStatus; source: string } => {
    if (ai[id]) return { status: ai[id].status, source: "AI summary of comments" };
    const s = sig[signalId];
    if (!s) return { status: "unclear", source: "Not mentioned in comments" };
    if (s.negations > s.mentions) return { status: "no", source: `${s.negations} comments say there is none` };
    return { status: "yes", source: `Mentioned in ${s.mentions} comments` };
  };
  const label = (s: PropertyStatus) => ({ yes: "Yes", no: "No", mixed: "Mixed", unclear: "Unclear" })[s];

  const cold = fromStudents("cold_calling");
  const cases = fromStudents("case_method", "cases");
  const guests = fromStudents("guest_speakers");
  const quant = fromStudents("quantitative");
  const tiles: Tile[] = [
    official?.final_exam != null
      ? { name: "FINAL EXAM", status: yesNo(official.final_exam),
          value: official.exam && !/determined/i.test(official.exam) ? official.exam : label(yesNo(official.final_exam)),
          source: official.exam && /determined/i.test(official.exam) ? "Official grading weights" : "Official" }
      : { name: "FINAL EXAM", ...fromStudents("final_exam"), value: label(fromStudents("final_exam").status) },
    official?.group_project != null
      ? { name: "GROUP PROJECT", status: yesNo(official.group_project), value: official.projects ?? "", source: "Official" }
      : { name: "GROUP PROJECT", ...fromStudents("group_projects"), value: label(fromStudents("group_projects").status) },
    { name: "COLD CALLING", ...cold, value: label(cold.status) },
    official?.participation_pct != null
      ? { name: "PARTICIPATION", status: official.participation_pct >= 40 ? "yes" : "mixed", value: `${official.participation_pct}% of grade`, source: "Official" }
      : { name: "PARTICIPATION", status: "unclear", value: "Unclear", source: "Not listed" },
    { name: "CASE METHOD", ...cases, value: label(cases.status) },
    { name: "GUEST SPEAKERS", ...guests, value: label(guests.status) },
    { name: "QUANTITATIVE", ...quant, value: label(quant.status) },
    { name: "ATTENDANCE", status: official?.attendance_mandatory ? "yes" : "unclear",
      value: official?.attendance_mandatory ? "Mandatory" : "Not stated", source: official ? "Official" : "Not listed" },
  ];
  return (
    <div className="props">
      {tiles.map((t) => {
        const Icon = ICON[t.status];
        return (
          <div key={t.name} className={`prop prop--${t.status}`}>
            <span className="prop__name">{t.name}</span>
            <span className="prop__value"><Icon />{t.value}</span>
            <span className="prop__src">{t.source}</span>
          </div>
        );
      })}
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

export function WorkloadMeter({ level }: { level: Insights["workload"]["level"] }) {
  const n = { light: 1, moderate: 2, heavy: 3, unclear: 0 }[level];
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="meter" role="img" aria-label={`Workload: ${level}`}>
        {[1, 2, 3].map((i) => <span key={i} className={`meter__seg${i <= n ? " is-on" : ""}`} />)}
      </div>
      <div className="row tiny muted" style={{ justifyContent: "space-between", maxWidth: 280 }}>
        <span>Light</span><span>Moderate</span><span>Heavy</span>
      </div>
    </div>
  );
}
