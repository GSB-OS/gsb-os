"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  RULES, SLOTS, UNSCOPED_KEYS, checkPlan, csvToItems, formatTime, itemFromCourse, makeCatalog,
  parseInbox, parseStoredPlan, planStorageKeys, planToCsv, resolvedSection, slotInfo, slotLabel, slotShort, starterPlan,
  type Flag, type GerStatus, type Plan, type PlanItem, type PlannerData, type SlotId,
} from "@/lib/academics/planner";
import { onTabKeyDown } from "@/components/academics/tabs";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;
const QUARTER_NAMES = ["Autumn", "Winter", "Spring", "Summer"] as const;

/** Offered that quarter: it has a section then, or it's independent study, which has no set quarter. */
function offeredIn(c: PlannerData["courses"][number], quarter: (typeof QUARTER_NAMES)[number]): boolean {
  return (c.sections[quarter]?.length ?? 0) > 0 || c.independent;
}
const DAY_START = 8 * 60;
const DAY_END = 20 * 60;

export default function Planner({ data, userId }: { data: PlannerData; userId: number }) {
  const cat = useMemo(() => makeCatalog(data), [data]);
  const keys = useMemo(() => planStorageKeys(userId), [userId]);
  const [plan, setPlan] = useState<Plan>(() => starterPlan(cat));
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [weekSlot, setWeekSlot] = useState<SlotId>("W1");
  const [confirmReset, setConfirmReset] = useState(false);
  const [showSummer, setShowSummer] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  // The confirmation's buttons go away when it closes, so focus goes back to "Start over".
  const closeReset = () => { setConfirmReset(false); resetRef.current?.focus(); };

  // Load the saved plan and anything added from course pages. Browser only.
  useEffect(() => {
    let next: Plan | null = null;
    let added: string[] = [];
    try {
      for (const k of UNSCOPED_KEYS) localStorage.removeItem(k);
      next = parseStoredPlan(localStorage.getItem(keys.plan));
      const inbox = parseInbox(localStorage.getItem(keys.inbox));
      if (inbox.length) {
        next ??= starterPlan(cat);
        for (const { code, slot } of inbox) {
          const item = itemFromCourse(code, slot, cat);
          if (item) { next.items.push(item); added.push(`${code} to ${slotShort(slot)}`); }
        }
        // Save before clearing the inbox, so a second run of this effect reads the merged plan.
        localStorage.setItem(keys.plan, JSON.stringify(next));
        localStorage.removeItem(keys.inbox);
      }
    } catch {
      added = [];
    }
    // Reading browser storage has to wait until after hydration, so this one-time sync sets state in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (next) setPlan(next);
    if (added.length) setNotice(`Added ${added.join(", ")}.`);
    setLoaded(true);
  }, [cat, keys]);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(keys.plan, JSON.stringify(plan)); } catch { /* storage full or blocked: the plan still works for this visit */ }
  }, [plan, loaded, keys]);

  const check = useMemo(() => checkPlan(plan, cat), [plan, cat]);
  const update = (fn: (p: Plan) => Plan) => setPlan((p) => fn(structuredClone(p)));
  const editItem = (id: string, change: Partial<PlanItem>) =>
    update((p) => ({ ...p, items: p.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }));
  const removeItem = (id: string) => update((p) => ({ ...p, items: p.items.filter((i) => i.id !== id) }));

  const addCourse = (slot: SlotId, raw: string): string | null => {
    const code = raw.split("·")[0].trim().toUpperCase().replace(/\s+/g, " ");
    if (!code) return "Type a course code, like STRAMGT 353.";
    const item = itemFromCourse(code, slot, cat);
    if (!item) return `We couldn't find ${code}. Pick a course from the list, or check the code on ExploreCourses.`;
    update((p) => ({ ...p, items: [...p.items, item] }));
    return null;
  };

  const exportCsv = () => {
    const blob = new Blob([planToCsv(plan, cat)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mba-course-plan.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importCsv = async (file: File) => {
    const { items, skipped } = csvToItems(await file.text(), cat);
    if (!items.length) { setNotice(skipped[0] ?? "That file has no courses we could read."); return; }
    update((p) => ({ ...p, items }));
    setNotice(`Imported ${items.length} courses.${skipped.length ? ` Skipped ${skipped.length} rows we couldn't read.` : ""}`);
  };

  const met = check.requirements.filter((r) => r.met).length;
  // Summer stays folded away unless the student opens it or already planned something there.
  const summerHasCourses = plan.items.some((i) => i.slot === "U1");
  const summerOpen = showSummer || summerHasCourses;
  const pct = Math.min(100, (check.counted / RULES.totalUnits) * 100);

  return (
    <div className="stack plan">
      <div className="filters">
        <div className="filters__row">
          <label className="small" htmlFor="start">Your class</label>
          <select id="start" className="gso-select" value={plan.startYear}
            onChange={(e) => update((p) => ({ ...p, startYear: Number(e.target.value) }))}>
            <option value={2025}>Class of 2027, started Autumn 2025</option>
            <option value={2026}>Class of 2028, started Autumn 2026</option>
          </select>
          <label className="small" htmlFor="ger">Global Experience Requirement</label>
          <select id="ger" className="gso-select" value={plan.ger}
            onChange={(e) => update((p) => ({ ...p, ger: e.target.value as GerStatus }))}>
            <option value="not_yet">Not yet</option>
            <option value="planned">Planned</option>
            <option value="done">Done</option>
          </select>
        </div>
        <div className="filters__row">
          <button type="button" className="gso-btn gso-btn--secondary gso-btn--sm" onClick={exportCsv}>Export to CSV</button>
          <button type="button" className="gso-btn gso-btn--secondary gso-btn--sm" onClick={() => fileRef.current?.click()}>Import CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden aria-label="CSV file to import"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
          <button ref={resetRef} type="button" className="gso-btn gso-btn--ghost gso-btn--sm" aria-expanded={confirmReset}
            aria-controls="reset-confirm" onClick={() => setConfirmReset(true)}>
            Start over
          </button>
          <span className="small muted">Saved in this browser only. The plan holds courses and units, never grades.</span>
        </div>
        {confirmReset && (
          <div id="reset-confirm" className="gso-alert gso-alert--warning" role="alert">
            <AlertIcon />
            <div className="stack" style={{ gap: "var(--space-3)" }}>
              <div>
                <p className="gso-alert__title">Start over with only the first-year core?</p>
                <p className="gso-alert__body">Every course you added is deleted from this plan. This can&apos;t be undone.</p>
              </div>
              <div className="row">
                <button type="button" className="gso-btn gso-btn--danger gso-btn--sm"
                  onClick={() => { setPlan(starterPlan(cat, plan.startYear)); setNotice("Started over with the first-year core."); closeReset(); }}>
                  Start over
                </button>
                <button type="button" className="gso-btn gso-btn--secondary gso-btn--sm" onClick={closeReset}>
                  Keep my plan
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {notice && (
        <div className="gso-alert gso-alert--info" role="status">
          <InfoIcon />
          <div><p className="gso-alert__body">{notice}</p></div>
        </div>
      )}

      <section className="plan-progress" aria-labelledby="progress-h">
        <div className="plan-progress__head">
          <h2 id="progress-h" className="plan-h2">Graduation progress</h2>
          <span className="small muted">{met} of {check.requirements.length} requirements met</span>
        </div>
        <div className="plan-units">
          <div className="plan-units__value"><strong>{fmt(check.counted)}</strong> <span className="muted">of {RULES.totalUnits} units that count</span></div>
          <div className="plan-units__track" role="img" aria-label={`${fmt(check.counted)} of ${RULES.totalUnits} units`}>
            {SLOTS.map((s) => {
              const n = plan.items.filter((i) => i.slot === s.id).reduce((t, i) => t + (check.countsByItem[i.id] ?? 0), 0);
              return n > 0 ? (
                <div key={s.id} className={`plan-units__seg plan-units__seg--${s.id}`} style={{ width: `${(n / RULES.totalUnits) * 100}%` }}
                  title={`${slotShort(s.id)}: ${fmt(n)} units`} />
              ) : null;
            })}
          </div>
          <div className="plan-units__legend tiny muted">
            {SLOTS.filter((s) => !s.summer).map((s) => <span key={s.id}><i className={`plan-units__dot plan-units__seg--${s.id}`} />{slotShort(s.id)}</span>)}
            <span>{pct >= 100 ? "All 90 planned" : `${fmt(RULES.totalUnits - check.counted)} still to plan`}</span>
          </div>
        </div>
        <ul className="plan-reqs">
          {check.requirements.map((r) => (
            <li key={r.id} className={`plan-req ${r.met ? "is-met" : ""}`}>
              <span className="plan-req__icon" aria-hidden="true">{r.met ? <CheckIcon /> : <DotIcon />}</span>
              <div>
                <div className="plan-req__label">{r.label}</div>
                <div className="tiny muted">Needs {r.required}</div>
              </div>
              <div className="plan-req__value">
                <strong>{r.planned}</strong>
                <div className="tiny muted">{r.met ? "Met" : r.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* One list per quarter, with only the courses offered that quarter. Typing any
          other code still works, and the quarter card says when it isn't offered. */}
      {QUARTER_NAMES.map((qn) => (
        <datalist key={qn} id={`planner-courses-${qn.toLowerCase()}`}>
          {data.courses.filter((c) => offeredIn(c, qn)).map((c) => <option key={c.code} value={`${c.code} · ${c.title}`} />)}
          {data.ats.filter((c) => c.quarters.includes(qn)).map((c) => <option key={c.code} value={`${c.code} · ${c.title} · across the street`} />)}
        </datalist>
      ))}

      <h2 className="plan-h2">Your quarters</h2>
      {([1, 2] as const).map((year) => (
        <div key={year} className="plan-year">
          <h3 className="plan-year__title">{year === 1 ? "First year" : "Second year"}</h3>
          <div className="plan-grid">
            {SLOTS.filter((s) => s.year === year && !s.summer).map((s) => (
              <QuarterCard key={s.id} slot={s.id} plan={plan} check={check} cat={cat}
                onEdit={editItem} onRemove={removeItem} onAdd={addCourse} onWeek={() => setWeekSlot(s.id)} />
            ))}
          </div>
          {year === 1 && (summerOpen ? (
            <div className="plan-summer">
              <QuarterCard slot="U1" plan={plan} check={check} cat={cat}
                onEdit={editItem} onRemove={removeItem} onAdd={addCourse} onWeek={() => setWeekSlot("U1")} />
              {!summerHasCourses && (
                <button type="button" className="gso-btn gso-btn--ghost gso-btn--sm" onClick={() => setShowSummer(false)}>Hide summer</button>
              )}
            </div>
          ) : (
            <div className="plan-summer plan-summer--closed">
              <p className="small muted" style={{ margin: 0 }}>{slotLabel("U1", plan.startYear)} is optional. Most students spend it at an internship.</p>
              <button type="button" className="gso-btn gso-btn--secondary gso-btn--sm" onClick={() => setShowSummer(true)}>Plan a summer quarter</button>
            </div>
          ))}
        </div>
      ))}

      <WeekView slot={weekSlot} setSlot={setWeekSlot} plan={plan} check={check} cat={cat} />

      <p className="tiny muted">
        Rules from MyGSB&apos;s academic policies for students entering 2026-27 and the GSB survival guide. Unofficial and
        made by students. Where the planner and the MBA Program or your official record disagree, they are right. Class
        times are from ExploreCourses for 2026-27.
      </p>
    </div>
  );
}

type Cat = ReturnType<typeof makeCatalog>;
type Check = ReturnType<typeof checkPlan>;

function QuarterCard({ slot, plan, check, cat, onEdit, onRemove, onAdd, onWeek }: {
  slot: SlotId; plan: Plan; check: Check; cat: Cat;
  onEdit: (id: string, c: Partial<PlanItem>) => void; onRemove: (id: string) => void;
  onAdd: (slot: SlotId, raw: string) => string | null; onWeek: () => void;
}) {
  const s = slotInfo(slot);
  const q = check.quarters[slot];
  const items = plan.items.filter((i) => i.slot === slot);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = `add-${slot}`;
  const tone = q.units > RULES.maxLoad ? "over" : !s.summer && q.units < RULES.minLoad ? "under" : "ok";

  return (
    <section className={`plan-q ${s.summer ? "plan-q--summer" : ""}`} aria-labelledby={`h-${slot}`}>
      <header className="plan-q__head">
        <div>
          <h3 id={`h-${slot}`} className="plan-q__title">{slotLabel(slot, plan.startYear)}</h3>
          <div className="tiny muted">{s.summer ? "Summer, optional" : `${s.quarter} of the ${s.year === 1 ? "first" : "second"} year`}</div>
        </div>
        <div className="plan-q__units"><strong>{fmt(q.units)}</strong> <span className="tiny muted">units</span></div>
      </header>

      <div className={`plan-load plan-load--${tone}`} role="img" aria-label={`${fmt(q.units)} of at most ${RULES.maxLoad} units`}>
        <div className="plan-load__fill" style={{ width: `${Math.min(100, (q.units / RULES.maxLoad) * 100)}%` }} />
        {[RULES.minLoad, RULES.lotteryCap].map((m) => <span key={m} className="plan-load__mark" style={{ left: `${(m / RULES.maxLoad) * 100}%` }} />)}
      </div>
      <div className="plan-load__axis tiny muted"><span>0</span><span style={{ left: "40%" }}>8</span><span style={{ left: "75%" }}>15</span><span>20</span></div>

      {q.flags.length > 0 && <Flags flags={q.flags} />}

      <ul className="plan-items">
        {items.map((it) => <ItemRow key={it.id} it={it} check={check} cat={cat} onEdit={onEdit} onRemove={onRemove} />)}
        {items.length === 0 && <li className="small muted plan-items__empty">No courses yet.</li>}
      </ul>

      <form className="plan-add" onSubmit={(e) => { e.preventDefault(); const err = onAdd(slot, draft); setError(err); if (!err) setDraft(""); }}>
        <label htmlFor={inputId} className="sr-only">Add a course to {slotLabel(slot, plan.startYear)}</label>
        <input id={inputId} className="gso-input" list={`planner-courses-${s.quarter.toLowerCase()}`} placeholder="Add a course, like STRAMGT 353"
          value={draft} onChange={(e) => setDraft(e.target.value)} aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-err` : undefined} />
        <button type="submit" className="gso-btn gso-btn--secondary gso-btn--sm">Add</button>
      </form>
      {error && <p id={`${inputId}-err`} className="gso-error">{error}</p>}
      {items.length > 0 && <button type="button" className="gso-link small plan-q__week" onClick={onWeek}>Show this week</button>}
    </section>
  );
}

function ItemRow({ it, check, cat, onEdit, onRemove }: {
  it: PlanItem; check: Check; cat: Cat; onEdit: (id: string, c: Partial<PlanItem>) => void; onRemove: (id: string) => void;
}) {
  const g = cat.gsb.get(it.code);
  const a = cat.ats.get(it.code);
  const range = g?.units ?? a?.units ?? [it.units, it.units];
  const sections = g?.sections[slotInfo(it.slot).quarter] ?? [];
  const sec = resolvedSection(it, cat);
  const flags = check.itemFlags[it.id] ?? [];
  const counts = check.countsByItem[it.id];
  const bad = flags.some((f) => f.level === "error");
  const tag = it.where === "ATS" ? "Across the street" : g?.core ? "Core" : g?.mf ? g.mf : g?.independent ? "Independent study" : "Elective";

  return (
    <li className={`plan-item ${bad ? "is-bad" : ""}`}>
      <div className="plan-item__top">
        <div className="plan-item__name">
          {g ? <Link className="gso-link plan-item__code" href={`/academics/courses/${g.slug}`}>{it.code}</Link>
            : <span className="plan-item__code">{it.code}</span>}
          <span className="small">{it.title}</span>
        </div>
        <button type="button" className="gso-btn gso-btn--ghost gso-btn--sm plan-item__del" 
          onClick={() => onRemove(it.id)}>Remove from plan<span className="sr-only"> {it.code}</span></button>
      </div>
      <div className="plan-item__meta">
        <span className={`gso-chip ${it.where === "ATS" ? "gso-chip--info" : g?.core ? "gso-chip--muted" : "gso-chip--academic"}`}>{tag}</span>
        {range[0] !== range[1] ? (
          <select className="gso-select plan-mini" aria-label={`Units for ${it.code}`} value={it.units}
            onChange={(e) => onEdit(it.id, { units: Number(e.target.value) })}>
            {Array.from({ length: range[1] - range[0] + 1 }, (_, k) => range[0] + k).map((u) => <option key={u} value={u}>{u} units</option>)}
          </select>
        ) : <span className="small">{it.units} {it.units === 1 ? "unit" : "units"}</span>}
        {(g?.basis === "either" || it.where === "ATS" || (g && g.basis !== it.basis)) ? (
          <select className="gso-select plan-mini" aria-label={`Grading for ${it.code}`} value={it.basis}
            onChange={(e) => onEdit(it.id, { basis: e.target.value as PlanItem["basis"] })}>
            <option value="letter">Letter</option>
            <option value="pf">Pass/fail</option>
          </select>
        ) : <span className="small muted">{it.basis === "pf" ? "Pass/fail" : "Letter"}</span>}
        {sections.length > 1 && (
          <select className="gso-select plan-mini" aria-label={`Section for ${it.code}`} value={it.section ?? ""}
            onChange={(e) => onEdit(it.id, { section: e.target.value || null })}>
            <option value="">Section</option>
            {sections.map((s) => (
              <option key={s.section} value={s.section}>
                {s.section} · {s.days.join(" ")} {s.start ? formatTime(s.start) : "TBA"} · {s.professors[0] ?? "Staff"}
              </option>
            ))}
          </select>
        )}
        {sec && sections.length === 1 && sec.start && <span className="small muted">{sec.days.join(" ")} {formatTime(sec.start)}</span>}
        {counts !== it.units && <span className="small muted">{fmt(counts)} count</span>}
      </div>
      {flags.length > 0 && <Flags flags={flags} />}
    </li>
  );
}

function Flags({ flags }: { flags: Flag[] }) {
  return (
    <ul className="plan-flags">
      {flags.map((f, i) => (
        <li key={i} className={`plan-flag plan-flag--${f.level}`}>
          <span aria-hidden="true">{f.level === "error" ? <AlertIcon /> : f.level === "warning" ? <AlertIcon /> : <InfoIcon />}</span>
          <span><span className="sr-only">{f.level === "error" ? "Problem: " : f.level === "warning" ? "Check: " : "Note: "}</span>{f.text}</span>
        </li>
      ))}
    </ul>
  );
}

function WeekView({ slot, setSlot, plan, check, cat }: { slot: SlotId; setSlot: (s: SlotId) => void; plan: Plan; check: Check; cat: Cat }) {
  const items = plan.items.filter((i) => i.slot === slot);
  const conflicted = new Set(check.quarters[slot].conflicts.flat());
  const placed = items.map((it) => ({ it, sec: resolvedSection(it, cat) })).filter((x) => x.sec && x.sec.start && x.sec.days.length);
  const unplaced = items.filter((it) => !placed.some((p) => p.it.id === it.id));
  const hours = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, k) => DAY_START / 60 + k);

  return (
    <section className="stack plan" aria-labelledby="week-h">
      <h2 id="week-h" className="plan-h2">Week view</h2>
      <div className="plan-scroll">
        <div className="gso-tabs" role="tablist" aria-label="Quarter">
          {SLOTS.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={slot === s.id} aria-controls="week-grid"
              tabIndex={slot === s.id ? 0 : -1} onClick={() => setSlot(s.id)}
              onKeyDown={(e) => onTabKeyDown(e, SLOTS.map((x) => x.id), slot, setSlot)}>{slotShort(s.id)}</button>
          ))}
        </div>
      </div>
      <div id="week-grid" className="week" role="img" aria-label={`Weekly schedule for ${slotLabel(slot, plan.startYear)}: ${placed.map((p) => `${p.it.code} ${p.sec!.days.join(" ")} ${formatTime(p.sec!.start)}`).join(", ") || "no scheduled courses"}`}>
        <div className="week__hours">
          {hours.map((h) => <span key={h} style={{ top: `${((h * 60 - DAY_START) / (DAY_END - DAY_START)) * 100}%` }}>{formatTime(`${h}:00`).replace(":00", "")}</span>)}
        </div>
        {DAYS.map((d) => {
          const today = placed.filter((p) => p.sec!.days.includes(d)).sort((x, y) => x.sec!.start.localeCompare(y.sec!.start));
          const lanes: string[] = [];
          const laneOf = new Map<string, number>();
          for (const p of today) {
            const free = lanes.findIndex((end) => end <= p.sec!.start);
            const lane = free === -1 ? lanes.length : free;
            lanes[lane] = p.sec!.end;
            laneOf.set(p.it.id, lane);
          }
          const width = 100 / Math.max(1, lanes.length);
          return (
            <div key={d} className="week__day">
              <div className="week__dayname">{d}</div>
              <div className="week__col">
                {hours.slice(1).map((h) => <span key={h} className="week__line" style={{ top: `${((h * 60 - DAY_START) / (DAY_END - DAY_START)) * 100}%` }} />)}
                {today.map(({ it, sec }) => {
                  const top = ((toMin(sec!.start) - DAY_START) / (DAY_END - DAY_START)) * 100;
                  const h = ((toMin(sec!.end) - toMin(sec!.start)) / (DAY_END - DAY_START)) * 100;
                  return (
                    <div key={it.id} className={`week__block ${conflicted.has(it.id) ? "is-conflict" : ""}`}
                      style={{ top: `${top}%`, height: `${h}%`, left: `${laneOf.get(it.id)! * width}%`, width: `${width}%` }}
                      title={`${it.code} ${formatTime(sec!.start)} to ${formatTime(sec!.end)}${sec!.to ? `, until ${sec!.to}` : ""}`}>
                      <strong>{it.code}</strong>
                      <span>{formatTime(sec!.start)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {unplaced.length > 0 && (
        <p className="small muted">
          Not on the calendar: {unplaced.map((i) => i.code).join(", ")}. Pick a section, or the course has no set meeting time.
        </p>
      )}
      {check.quarters[slot].conflicts.length > 0 && (
        <p className="small"><strong className="plan-flag--error">Time conflicts are marked in red.</strong> Some half-quarter courses share a slot without clashing, and the planner checks their dates too.</p>
      )}
    </section>
  );
}

function toMin(t: string) { const [h, m] = t.split(":").map(Number); return h * 60 + m; }
function fmt(n: number) { return Number.isInteger(n) ? String(n) : n.toFixed(1); }

function CheckIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M4 10.5l4 4 8-9" /></svg>; }
function DotIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="6.5" /></svg>; }
function AlertIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 3l8 14H2z" /><path d="M10 8v4M10 14.5v.5" /></svg>; }
function InfoIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7.5" /><path d="M10 9v5M10 6v.5" /></svg>; }
