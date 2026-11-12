"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ATS_DEFAULT_FILTERS, LIGHT_HOURS, filterAts, plural, quarterLabel, subjectCounts,
  type AtsCourseSummary, type AtsFilters,
} from "@/lib/academics/ats";
import { ScoreRing } from "@/components/academics/visuals";

export default function AtsCatalog({ courses }: { courses: AtsCourseSummary[] }) {
  const [f, setF] = useState<AtsFilters>(ATS_DEFAULT_FILTERS);
  const shown = useMemo(() => filterAts(courses, f), [courses, f]);
  const subjects = useMemo(() => subjectCounts(courses), [courses]);
  const set = <K extends keyof AtsFilters>(k: K, v: AtsFilters[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const toggle = (k: "hasRatings" | "light" | "countsOnly", label: string) => (
    <button type="button" className="toggle" aria-pressed={f[k]} onClick={() => set(k, !f[k])}>{label}</button>
  );

  return (
    <div className="stack">
      <div className="filters" role="search">
        <div className="filters__row">
          <input aria-label="Search courses" className="gso-input" placeholder="Search by code, title or department" value={f.query}
            onChange={(e) => set("query", e.target.value)} />
          <select className="gso-select" aria-label="Department" value={f.subject} onChange={(e) => set("subject", e.target.value)}>
            <option value="All">All departments</option>
            {subjects.map((d) => <option key={d.subject} value={d.subject}>{d.subject} ({d.count})</option>)}
          </select>
          <select className="gso-select" aria-label="Quarter" value={f.quarter}
            onChange={(e) => set("quarter", e.target.value as AtsFilters["quarter"])}>
            <option value="Any">Any quarter (2024-25)</option>
            <option value="Autumn">Autumn 2024</option>
            <option value="Winter">Winter 2025</option>
            <option value="Spring">Spring 2025</option>
          </select>
          <select className="gso-select" aria-label="Sort" value={f.sort}
            onChange={(e) => set("sort", e.target.value as AtsFilters["sort"])}>
            <option value="students">Sort: most GSB students</option>
            <option value="rating">Sort: highest rated</option>
            <option value="hours">Sort: lightest hours</option>
            <option value="code">Sort: course code</option>
          </select>
        </div>
        <div className="filters__row">
          {toggle("hasRatings", "Has Carta ratings")}
          {toggle("light", `Under ${LIGHT_HOURS} hours a week`)}
          {toggle("countsOnly", "Counts toward the MBA")}
        </div>
      </div>

      <p className="small muted" aria-live="polite">{shown.length} of {courses.length} courses</p>

      {shown.length === 0 ? (
        <div className="gso-empty">
          <p className="gso-empty__title">No courses match</p>
          <p className="gso-empty__body">Check the spelling, search by course code, or turn off a filter.</p>
          <button className="gso-btn gso-btn--secondary" type="button" onClick={() => setF(ATS_DEFAULT_FILTERS)}>Clear filters</button>
        </div>
      ) : (
        <div className="gso-grid gso-grid--3">
          {shown.map((c) => <AtsCard key={c.code} c={c} />)}
        </div>
      )}
    </div>
  );
}

function AtsCard({ c }: { c: AtsCourseSummary }) {
  return (
    <Link href={`/academics/across-the-street/${c.slug}`} className="gso-card ccard">
      <div className="ccard__top">
        <div className="stack" style={{ gap: "var(--space-1)", minWidth: 0 }}>
          <span className="gso-code">{c.code} · {c.units} {c.units === "1" ? "unit" : "units"}</span>
          <h3 className="ccard__title">{c.title}</h3>
        </div>
        <ScoreRing value={c.rating} label={`${c.code} Carta rating`} />
      </div>
      <div className="ccard__facts">
        {c.quarters.map((q) => <span key={q} className="gso-chip gso-chip--plain gso-chip--muted">{quarterLabel(q)}</span>)}
        {!c.counts_toward_degree && <span className="gso-chip gso-chip--plain gso-chip--danger">Under 100, doesn&apos;t count</span>}
      </div>
      <div className="gso-card__footer">
        <span className="small"><strong>{plural(c.gsb_students, "GSB student")}</strong></span>
        <span className="small muted">
          {c.hours !== null ? `${c.hours.toFixed(1)} hours a week` : "No hours on Carta"}
        </span>
        {c.num_ratings > 0 && <span className="small muted">{plural(c.num_ratings, "rating")}</span>}
      </div>
    </Link>
  );
}
