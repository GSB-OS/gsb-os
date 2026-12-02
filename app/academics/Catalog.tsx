"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, SearchX } from "lucide-react";
import { DEFAULT_FILTERS, filterCourses, lotteryHint, overallRating, type CatalogFilters } from "@/lib/academics/filters";
import type { CourseSummary } from "@/lib/academics/types";
import { TOPICS, TOPIC_LABEL, type TopicId } from "@/lib/academics/topics";
import type { StudentRating } from "@/lib/academics/reviews";
import { ratingLabel } from "@/lib/academics/validation";
import { DimBars, ScoreRing } from "@/components/academics/visuals";
import { onTabKeyDown } from "@/components/academics/tabs";

const CATEGORIES = ["All", "Core", "Management Foundations", "Elective"] as const;
const SIGNAL_LABEL: Record<string, string> = {
  cold_calling: "Cold calls", group_projects: "Group work", final_exam: "Final exam", midterm: "Midterm",
  light_workload: "Light load", heavy_workload: "Heavy load", readings: "Reading-heavy", cases: "Cases",
  guest_speakers: "Guests", practical: "Practical", quantitative: "Quant", discussion: "Discussion",
};

export default function Catalog({
  courses,
  studentRatings,
  initialFilters = DEFAULT_FILTERS,
}: {
  courses: CourseSummary[];
  studentRatings: Record<string, StudentRating>;
  initialFilters?: CatalogFilters;
}) {
  const [f, setF] = useState<CatalogFilters>(initialFilters);
  const shown = useMemo(() => filterCourses(courses, f), [courses, f]);
  const set = <K extends keyof CatalogFilters>(k: K, v: CatalogFilters[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const [topicsOpen, setTopicsOpen] = useState(false);
  // How many courses each topic would show with the other filters as they are.
  const topicCounts = useMemo(() => {
    const base = filterCourses(courses, { ...f, topic: "Any" });
    return Object.fromEntries(TOPICS.map((t) => [t.id, base.filter((c) => c.topics.includes(t.id)).length])) as Record<TopicId, number>;
  }, [courses, f]);
  const toggle = (k: "noFinal" | "groupProject" | "noColdCalling" | "aiAllowed", label: string) => (
    <button type="button" className="toggle" aria-pressed={f[k]} onClick={() => set(k, !f[k])}>{label}</button>
  );

  return (
    <div className="stack">
      <div className="filters" role="search">
        <div className="filters__row">
          <label className="sr-only" htmlFor="q">Search courses</label>
          <input id="q" type="search" className="gso-input" placeholder="Search by code, title or instructor" value={f.query}
            onChange={(e) => set("query", e.target.value)} />
          <select className="gso-select" aria-label="Quarter" value={f.quarter}
            onChange={(e) => set("quarter", e.target.value as CatalogFilters["quarter"])}>
            <option value="Any">Any quarter (2026-27)</option>
            <option value="Autumn">Autumn</option><option value="Winter">Winter</option>
            <option value="Spring">Spring</option><option value="Summer">Summer</option>
          </select>
          <select className="gso-select" aria-label="Sort" value={f.sort}
            onChange={(e) => set("sort", e.target.value as CatalogFilters["sort"])}>
            <option value="rating">Sort: highest rated</option>
            <option value="comments">Sort: most reviewed</option>
            <option value="code">Sort: course code</option>
          </select>
        </div>
        <div className="filters__row">
          <div className="gso-tabs" role="tablist" aria-label="Category">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" role="tab" aria-selected={f.category === c} aria-controls="catalog-results"
                tabIndex={f.category === c ? 0 : -1} onClick={() => set("category", c)}
                onKeyDown={(e) => onTabKeyDown(e, CATEGORIES, f.category, (v) => set("category", v))}>
                {c === "Management Foundations" ? "Foundations" : c}
              </button>
            ))}
          </div>
          {toggle("noFinal", "No final exam")}
          {toggle("groupProject", "Group project")}
          {toggle("noColdCalling", "No cold-call mentions")}
          {toggle("aiAllowed", "AI tools allowed")}
          <button type="button" className="toggle topics-btn" aria-expanded={topicsOpen} aria-controls="topics-panel"
            aria-pressed={f.topic !== "Any"} onClick={() => setTopicsOpen((o) => !o)}>
            {f.topic === "Any" ? "Topics" : `Topic: ${TOPIC_LABEL[f.topic]}`}
            <ChevronDown aria-hidden="true" className="topics-btn__chev" />
          </button>
        </div>
        {topicsOpen && (
          <div id="topics-panel" className="topics" role="group" aria-label="Topics">
            <button type="button" className="toggle" aria-pressed={f.topic === "Any"} onClick={() => set("topic", "Any")}>Any topic</button>
            {TOPICS.map((t) => (
              <button key={t.id} type="button" className="toggle" aria-pressed={f.topic === t.id}
                onClick={() => set("topic", f.topic === t.id ? "Any" : t.id)}>
                {t.label} <span className="topics__n">{topicCounts[t.id]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div id="catalog-results" className="stack">
        <h2 className="sr-only">Courses</h2>
        <p className="small muted" aria-live="polite">
          {shown.length} of {courses.length} courses
        </p>

        {shown.length === 0 ? (
          <div className="gso-empty">
            <SearchX aria-hidden="true" />
            <h3 className="gso-empty__title">
              {f.query.trim() ? `No courses match \u201c${f.query.trim()}\u201d` : "No courses match these filters"}
            </h3>
            <p className="gso-empty__body">Check the spelling, search by course code, or turn off a filter.</p>
            <button className="gso-btn gso-btn--secondary" type="button" onClick={() => setF(DEFAULT_FILTERS)}>Clear filters</button>
          </div>
        ) : (
          <div className="gso-grid gso-grid--3">
            {shown.map((c) => <CourseCard key={c.code} c={c} students={studentRatings[c.slug]} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function CourseCard({ c, students }: { c: CourseSummary; students?: StudentRating }) {
  const overall = overallRating(c.rating);
  const hint = lotteryHint(c);
  return (
    <Link href={`/academics/courses/${c.slug}`} className="gso-card ccard">
      <div className="ccard__top">
        <div className="stack" style={{ gap: 4, minWidth: 0 }}>
          <span className="gso-code">{c.code}{c.units ? ` · ${c.units} units` : ""}</span>
          <h3 className="ccard__title">{c.title}</h3>
        </div>
        <ScoreRing value={overall} label={`${c.code} overall rating`} />
      </div>
      <div className="ccard__facts">
        <span className={`gso-chip gso-chip--plain ${c.category === "Elective" ? "gso-chip--muted" : "gso-chip--info"}`}>
          {c.category === "Management Foundations" ? "Foundations" : c.category}
        </span>
        {c.level && <span className="gso-chip gso-chip--plain gso-chip--muted">{c.level}</span>}
        {c.offered_2026_27.map((q) => <span key={q} className="gso-chip gso-chip--plain gso-chip--muted">{q}</span>)}
        {c.official?.final_exam === false && <span className="gso-chip gso-chip--plain gso-chip--success">No final</span>}
        {c.official?.group_project && <span className="gso-chip gso-chip--plain gso-chip--muted">Group project</span>}
      </div>
      {overall !== null && <DimBars rating={c.rating} />}
      <div className="gso-card__footer">
        {students && (
          <span className="small">Students on GSB OS: {ratingLabel(students.average, students.count)}</span>
        )}
        {c.comment_count > 0 ? (
          <span className="small muted">{c.comment_count} comments</span>
        ) : (
          <span className="small muted">No evaluations yet</span>
        )}
        {c.top_signals.slice(0, 2).map((s) => (
          <span key={s} className="gso-chip gso-chip--plain gso-chip--muted">{SIGNAL_LABEL[s] ?? s}</span>
        ))}
        {hint && <span className="gso-chip gso-chip--plain gso-chip--danger">{hint}</span>}
      </div>
    </Link>
  );
}
