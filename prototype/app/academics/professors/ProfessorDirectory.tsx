"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  DEFAULT_PROFESSOR_FILTERS, QUARTERS, filterProfessors, listWords, plural, quarterLabel,
  type ProfessorFilters, type ProfessorSummary,
} from "@/lib/academics/professors";
import { ScoreRing } from "@/components/academics/visuals";
import styles from "./professors.module.css";

const MAX_COURSE_CHIPS = 4;

export default function ProfessorDirectory({ profs }: { profs: ProfessorSummary[] }) {
  const [f, setF] = useState<ProfessorFilters>(DEFAULT_PROFESSOR_FILTERS);
  const shown = useMemo(() => filterProfessors(profs, f), [profs, f]);
  const set = <K extends keyof ProfessorFilters>(k: K, v: ProfessorFilters[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const toggle = (k: "rated" | "sponsors390", label: string) => (
    <button type="button" className="toggle" aria-pressed={f[k]} onClick={() => set(k, !f[k])}>{label}</button>
  );

  return (
    <div className="stack">
      <div className="filters" role="search">
        <div className="filters__row">
          <label className="gso-label" htmlFor="prof-q" style={{ position: "absolute", left: -9999 }}>Search professors</label>
          <input id="prof-q" className="gso-input" placeholder="Search by name, course code or title" value={f.query}
            onChange={(e) => set("query", e.target.value)} />
          <select className="gso-select" aria-label="Quarter" value={f.quarter}
            onChange={(e) => set("quarter", e.target.value as ProfessorFilters["quarter"])}>
            <option value="All">All professors</option>
            <option value="Any">Teaching in 2026-27</option>
            {QUARTERS.map((q) => <option key={q} value={q}>Teaching in {quarterLabel(q)}</option>)}
          </select>
          <select className="gso-select" aria-label="Sort" value={f.sort}
            onChange={(e) => set("sort", e.target.value as ProfessorFilters["sort"])}>
            <option value="name">Sort: name</option>
            <option value="teaching">Sort: highest teaching score</option>
          </select>
        </div>
        <div className="filters__row">
          {toggle("rated", "Has evaluations")}
          {toggle("sponsors390", "Sponsors GSBGEN 390")}
        </div>
      </div>

      <p className="small muted" aria-live="polite">
        {shown.length} of {plural(profs.length, "professor")}
        {f.sort === "teaching" ? ". Scores with few comments are pulled toward the typical score, so one small course doesn't top the list." : ""}
      </p>

      {shown.length === 0 ? (
        <div className="gso-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <p className="gso-empty__title">{f.query.trim() ? `No professors match "${f.query.trim()}"` : "No professors match"}</p>
          <p className="gso-empty__body">Check the spelling, search by course code, or turn off a filter.</p>
          <button className="gso-btn gso-btn--secondary" type="button" onClick={() => setF(DEFAULT_PROFESSOR_FILTERS)}>Clear filters</button>
        </div>
      ) : (
        <div className="gso-grid gso-grid--3">
          {shown.map((p) => <ProfessorCard key={p.slug} p={p} />)}
        </div>
      )}
    </div>
  );
}

function ProfessorCard({ p }: { p: ProfessorSummary }) {
  const courses = p.courses_2026_27;
  const extra = courses.length - MAX_COURSE_CHIPS;
  return (
    <Link href={`/academics/professors/${p.slug}`} className={`gso-card ${styles.card}`}>
      <div className={styles.cardTop}>
        <div className={styles.cardName}>
          <h3 className="gso-card__title">{p.name}</h3>
          <p className="gso-card__meta">
            {p.quarters_2026_27.length > 0
              ? `Teaching ${listWords(p.quarters_2026_27)} 2026-27`
              : "Not teaching in 2026-27"}
          </p>
        </div>
        <ScoreRing value={p.rating.teaching} label={`${p.name} teaching score`} />
      </div>
      {courses.length > 0 && (
        <div className={styles.chips}>
          {courses.slice(0, MAX_COURSE_CHIPS).map((c) => (
            <span key={c.code} className="gso-chip gso-chip--plain gso-chip--muted" title={c.title}>{c.code}</span>
          ))}
          {extra > 0 && <span className="small muted">and {extra} more</span>}
        </div>
      )}
      <div className="gso-card__footer">
        <span className="small muted">
          {p.eval_terms > 0 ? `Teaching score · ${plural(p.eval_terms, "evaluated term")}` : "No evaluations yet"}
        </span>
        {p.sponsor_390.length > 0 && <span className="gso-chip gso-chip--plain gso-chip--info">GSBGEN 390 sponsor</span>}
      </div>
    </Link>
  );
}
