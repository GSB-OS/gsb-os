import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getCourse, isAcademicsDataMissing } from "@/lib/academics/data";
import { descriptionExcerpt, fullInstructorNames, gradingTotal, lotteryHint, overallRating, syllabusTerm } from "@/lib/academics/filters";
import type { CourseDetail, Evaluation } from "@/lib/academics/types";
import AddToPlan from "./AddToPlan";
import DataMissing from "../../DataMissing";
import ProfessorNames from "@/components/academics/ProfessorNames";
import CourseReviews from "@/components/academics/CourseReviews";
import { AssignmentList, Distribution, GradingSummary, PropertyTiles, ScoreRing, SignalBars, Themes, WorkloadMeter } from "@/components/academics/visuals";

// Signed-in students only, so each page renders per request.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCourse(slug).catch((e) => {
    if (isAcademicsDataMissing(e)) return null;
    throw e;
  });
  return { title: c ? `${c.code} ${c.title}` : "Course not found" };
}

/** Weighted average of the per-term distributions, by number of comments. */
function pooledDist(evals: Evaluation[], key: keyof Evaluation["dist"]): number[] {
  const w = evals.map((e) => Math.max(1, e.comments));
  const total = w.reduce((a, b) => a + b, 0);
  return [0, 1, 2, 3, 4].map((i) => Math.round(evals.reduce((s, e, j) => s + (e.dist[key][i] ?? 0) * w[j], 0) / total));
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function CoursePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SearchParams }) {
  const { slug } = await params;
  const query = await searchParams;
  const user = await requireUser(`/academics/courses/${slug}`);
  let c: CourseDetail | null;
  try {
    c = await getCourse(slug);
  } catch (e) {
    if (isAcademicsDataMissing(e)) return <DataMissing />;
    throw e;
  }
  if (!c) notFound();
  const overall = overallRating(c.rating);
  const hint = lotteryHint(c);

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> / {c.code}
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">{c.code}{c.units ? ` · ${c.units} UNITS` : ""}{c.group ? ` · ${c.group.toUpperCase()}` : ""}</p>
          <h1 className="gso-pagehead__title">{c.title}</h1>
          <div className="row" style={{ marginTop: "var(--space-3)" }}>
            <span className={`gso-chip gso-chip--plain ${c.category === "Elective" ? "gso-chip--muted" : "gso-chip--info"}`}>{c.category}</span>
            {c.level && <span className="gso-chip gso-chip--plain gso-chip--muted">{c.level}</span>}
            {c.offered_2026_27.length > 0
              ? c.offered_2026_27.map((q) => <span key={q} className="gso-chip gso-chip--plain gso-chip--success">{q} 2026-27</span>)
              : <span className="gso-chip gso-chip--plain gso-chip--muted">Not scheduled in 2026-27</span>}
            {hint && <span className="gso-chip gso-chip--plain gso-chip--danger">{hint}</span>}
          </div>
          <div style={{ marginTop: "var(--space-3)" }}>
            <AddToPlan code={c.code} offered={c.offered_2026_27} userId={user.id} />
          </div>
        </div>
      </div>

      <RatingsBlock c={c} overall={overall} />

      <section className="section" aria-labelledby="glance">
        <h2 id="glance" className="heading-2">At a glance</h2>
        <PropertyTiles official={c.official} syllabus={c.syllabus} insights={c.insights} signals={c.signals} />
        {c.official?.grading_breakdown && (
          <p className="small muted" style={{ margin: 0 }}>Grading: {c.official.grading_breakdown}. {c.official.format ?? ""}{c.official.pass_fail ? ` · ${c.official.pass_fail}` : ""}</p>
        )}
      </section>

      <section className="section" aria-labelledby="students">
        <h2 id="students" className="heading-2">What students say</h2>
        <AiPanel c={c} />
        {c.signals.length > 0 && (
          <div className="mentions">
            <h3 className="label" style={{ margin: 0 }}>Mentioned in comments</h3>
            <p className="tiny muted" style={{ margin: 0 }}>Share of the {c.comment_count} comments that mention each topic, by keyword.</p>
            <SignalBars signals={c.signals.slice(0, 8)} total={c.comment_count} />
          </div>
        )}
      </section>

      {c.evaluations.length > 0 && (
        <section className="section" aria-labelledby="history">
          <h2 id="history" className="heading-2">Ratings by term and instructor</h2>
          {/* Scrolls sideways on phones, so it takes focus to scroll with the arrow keys. */}
          <div className="table-wrap" role="group" aria-labelledby="history" tabIndex={0}>
            <table className="table">
              <thead><tr><th>TERM</th><th>INSTRUCTOR</th><th>CONTENT</th><th>TEACHING</th><th>LEARNING</th><th>COMMENTS</th></tr></thead>
              <tbody>
                {[...c.evaluations].reverse().map((e) => (
                  <tr key={e.term + e.instructor}>
                    <td>{e.term}</td><td><ProfessorNames names={e.instructor} /></td>
                    <td className="num"><Bar v={e.content} /></td><td className="num"><Bar v={e.teaching} /></td><td className="num"><Bar v={e.learning} /></td>
                    <td className="num">{e.comments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {c.rounds.length > 0 && (
        <section className="section" aria-labelledby="lottery">
          <h2 id="lottery" className="heading-2">Last year&apos;s lottery</h2>
          <p className="small muted" style={{ margin: 0 }}>The earlier a section filled, the harder it was to get a seat.</p>
          <LotteryCards rounds={c.rounds} />
        </section>
      )}

      {c.sections_2026_27.length > 0 && (
        <section className="section" aria-labelledby="sections">
          <h2 id="sections" className="heading-2">Sections in 2026-27</h2>
          <div className="table-wrap" role="group" aria-labelledby="sections" tabIndex={0}>
            <table className="table">
              <thead><tr><th>TERM</th><th>SECTION</th><th>INSTRUCTORS</th><th>WHEN</th><th>ROOM</th><th>SEATS</th></tr></thead>
              <tbody>
                {c.sections_2026_27.map((s) => (
                  <tr key={s.term + s.section}>
                    <td>{s.term.replace("2026-2027 ", "")}</td><td>{s.section}</td><td><ProfessorNames names={s.instructors} /></td>
                    <td>{s.days} {s.time}</td><td>{s.location}</td>
                    <td className="num">{s.enrolled}/{s.capacity} {s.status === "Closed" ? "· Full" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {c.description && (
        <section className="section" aria-labelledby="desc">
          <h2 id="desc" className="heading-2">Course description</h2>
          <CourseDescription text={c.description} />
        </section>
      )}

      <SyllabusSection c={c} />

      <CourseReviews slug={slug} user={user} done={one(query.done)} confirm={one(query.delete)} />
    </>
  );
}

/** The registrar's description, shortened to its first sentences, with the full text one click away. */
function CourseDescription({ text }: { text: string }) {
  const short = descriptionExcerpt(text);
  if (short === text.trim()) return <p className="desc">{text}</p>;
  return (
    <div className="stack" style={{ gap: "var(--space-2)" }}>
      <p className="desc">{short}</p>
      <details className="desc-full">
        <summary>Read the full description</summary>
        <p className="desc">{text}</p>
      </details>
    </div>
  );
}

function Bar({ v }: { v: number | null }) {
  if (v === null) return <>–</>;
  return (
    <span className="row" style={{ gap: 8, flexWrap: "nowrap" }} title={`${v.toFixed(2)} / 5`}>
      <span style={{ display: "inline-block", width: 60, height: 6, background: "var(--surface-sunken)", borderRadius: 999 }}>
        <span style={{ display: "block", width: `${(v / 5) * 100}%`, height: "100%", background: "var(--rating)", borderRadius: "0 4px 4px 0" }} />
      </span>
      {v.toFixed(1)}
    </span>
  );
}

function RatingsBlock({ c, overall }: { c: CourseDetail; overall: number | null }) {
  if (c.evaluations.length === 0) {
    return (
      <div className="gso-alert gso-alert--info" role="status">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v4h1" /></svg>
        <div><p className="gso-alert__title">No official evaluations yet</p><p className="gso-alert__body">New course, not taught in 2024-26, or an Autumn core course that MyGSB doesn&apos;t show to MBA2s.</p></div>
      </div>
    );
  }
  const dims = [["Content", "content"], ["Teaching", "teaching"], ["Learning", "learning"]] as const;
  return (
    <div className="stats ratings" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
      <div className="stat stat--hero row" style={{ gap: "var(--space-4)", flexWrap: "nowrap" }}>
        <ScoreRing value={overall} size={104} label="Overall rating" />
        <div>
          <div className="stat__label">Overall</div>
          <div className="small muted">{c.eval_terms} {c.eval_terms === 1 ? "term" : "terms"} of official evaluations</div>
          {/* On a phone the three breakdown cards are hidden and their scores show here (user test, issue #108). */}
          <dl className="ratings__compact">
            {dims.map(([label, key]) => (
              <div key={key}><dt>{label}</dt><dd>{c.rating[key]?.toFixed(1) ?? "–"}</dd></div>
            ))}
          </dl>
        </div>
      </div>
      {dims.map(([label, key]) => (
        <div className="stat stack ratings__dim" key={key} style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="stat__label">{label}</span>
            <span className="stat__value" style={{ fontSize: 24, lineHeight: "32px" }}>{c.rating[key]?.toFixed(1) ?? "–"}</span>
          </div>
          <Distribution pcts={pooledDist(c.evaluations, key)} label={label} />
        </div>
      ))}
    </div>
  );
}

function AiPanel({ c }: { c: CourseDetail }) {
  const ins = c.insights;
  if (!ins) {
    return (
      <div className="ai">
        <p className="small muted" style={{ margin: 0 }}>
          {c.comment_count > 0
            ? `No summary of this course's ${c.comment_count} comments yet. The official scores above are the best guide for now.`
            : "No evaluation comments to summarize for this course yet."}
        </p>
      </div>
    );
  }
  return (
    <div className="ai">
      {ins._meta?.sample && <span className="badge-placeholder" style={{ justifySelf: "start" }}>Sample</span>}
      <p className="ai__summary">{ins.summary}</p>
      <Themes themes={ins.themes} />
      <div>
        <h4 className="label" style={{ margin: "0 0 var(--space-2)" }}>Key insights</h4>
        <ul className="list">{ins.key_insights.map((k) => <li key={k}>{k}</li>)}</ul>
      </div>
      <div className="two-col">
        <div><h4 className="label" style={{ margin: "0 0 var(--space-2)" }}>Students liked</h4><ul className="list pros">{ins.pros.map((p) => <li key={p}>{p}</li>)}</ul></div>
        <div><h4 className="label" style={{ margin: "0 0 var(--space-2)" }}>Watch out for</h4><ul className="list cons">{ins.cons.map((p) => <li key={p}>{p}</li>)}</ul></div>
      </div>
      <div className="two-col">
        <div className="stack" style={{ gap: 8 }}>
          <h4 className="label" style={{ margin: 0 }}>Workload</h4>
          <WorkloadMeter level={ins.workload.level} />
          <p className="small" style={{ margin: 0 }}>{ins.workload.note}</p>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <h4 className="label" style={{ margin: 0 }}>Best for</h4>
          <p className="small" style={{ margin: 0 }}>{ins.best_for}</p>
        </div>
      </div>
      {ins.tips.length > 0 && (
        <div><h4 className="label" style={{ margin: "0 0 var(--space-2)" }}>Tips</h4><ul className="list">{ins.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>
      )}
      {ins.instructor_notes.length > 0 && (
        <div className="stack" style={{ gap: "var(--space-3)" }}>
          <h4 className="label" style={{ margin: 0 }}>Instructors</h4>
          <div className="inotes">
            {ins.instructor_notes.map((n) => (
              <div key={n.instructor} className="inote">
                <p className="inote__name">{n.instructor}</p>
                <p className="inote__body">{n.note}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="tiny muted" style={{ margin: 0 }}>
        {ins._meta?.sample ? "Sample written during development. " : ""}Summarized by AI from {ins._meta?.comments ?? c.comment_count} anonymous evaluation comments. It paraphrases and never quotes.
      </p>
    </div>
  );
}

/** Last year's lottery, one card per section: the round it filled in, as a track of rounds colored by how competitive it was. */
function LotteryCards({ rounds }: { rounds: CourseDetail["rounds"] }) {
  const closedAt = (r: CourseDetail["rounds"][number]) => (/^\d+$/.test(r.closed) ? Number(r.closed) : null);
  const last = Math.max(5, ...rounds.map((r) => closedAt(r) ?? 0));
  return (
    <ul className="lottery">
      {rounds.map((r, i) => {
        const n = closedAt(r);
        const tone = n === null || n <= 1 ? "hot" : n <= 3 ? "warm" : "easy";
        const verdict = n === null ? "Filled before MBA1 bidding" : tone === "hot" ? "Very competitive" : tone === "warm" ? "Competitive" : "Easier to get";
        return (
          <li key={i} className={`lottery__card lottery--${tone}`}>
            <p className="lottery__eyebrow">{r.round.replace(" Elective Registration 2025-26", "").replace(" 2025-26", "")} · §{r.section}</p>
            <p className="lottery__who">{r.instructor}</p>
            <p className="lottery__round">{n === null ? "MBA2 rounds" : `Round ${n}`}</p>
            <span className="lottery__track" aria-hidden="true">
              {Array.from({ length: last + 1 }, (_, k) => <span key={k} className={n === null || k <= n ? "is-on" : undefined} />)}
            </span>
            <p className="lottery__verdict">{n === null ? verdict : `Filled in round ${n}. ${verdict}.`}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** "3 graded · 3 more without a grade of their own · all graded work is in groups" */
function assignmentSummary(list: { group: boolean; weight_pct: number | null }[]): string {
  const graded = list.filter((a) => a.weight_pct != null);
  const parts = [graded.length === 1 ? "1 graded" : `${graded.length} graded`];
  const rest = list.length - graded.length;
  if (rest > 0) parts.push(`${rest} more without a grade of their own`);
  if (graded.length > 1 && graded.every((a) => a.group)) parts.push("all graded work is in groups");
  if (graded.length > 1 && graded.every((a) => !a.group)) parts.push("all graded work is individual");
  return parts.join(" · ");
}

function CheckMark() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;
}

function SyllabusSection({ c }: { c: CourseDetail }) {
  const s = c.syllabus;
  if (!s) {
    return (
      <section className="section" aria-labelledby="syllabus">
        <h2 id="syllabus" className="heading-2">From the syllabus</h2>
        <p className="small muted" style={{ margin: 0 }}>No syllabus is posted on MyGSB for this course in 2025-27.</p>
      </section>
    );
  }
  const loadLevel = { light: "light", moderate: "moderate", heavy: "heavy", unclear: "unclear" } as const;
  const policies: [string, string][] = [
    ["AI tools", s.ai_policy.note || ({ allowed: "Allowed", limited: "Limited", prohibited: "Not allowed", unclear: "Not stated" }[s.ai_policy.stance])],
    ["Cold calling", s.cold_calling.note || ({ yes: "Yes", no: "No", unclear: "Not stated" }[s.cold_calling.status])],
    ["Attendance", s.attendance_policy || "Not stated"],
    ["Laptops", s.laptop_policy || "Not stated"],
  ];
  return (
    <section className="section" aria-labelledby="syllabus">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 id="syllabus" className="heading-2" style={{ margin: 0 }}>From the syllabus</h2>
        <span className="small muted">
          {s._meta
            ? `${syllabusTerm(s._meta.term)} · ${fullInstructorNames(s._meta.instructors, c.instructors_2026_27)} · ${s._meta.pages} pages`
            : ""}
        </span>
      </div>
      <p style={{ margin: 0, maxWidth: "var(--reading-max)" }}>{s.summary}</p>
      <div className="syl-main">
        <div className="gso-card syl-card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3 className="heading-3" style={{ margin: 0 }}>How you&apos;re graded</h3>
            {(() => {
              const total = gradingTotal(s.grading);
              if (total === 100) return <span className="syl-ok"><CheckMark />Adds to 100%</span>;
              if (s.final_exam === "no" && s.midterm === "no") return <span className="small muted">No exams</span>;
              return null;
            })()}
          </div>
          <GradingSummary grading={s.grading} />
          {(() => {
            // Say so when the syllabus's own weights don't add to 100 (user test, issue #106).
            const total = gradingTotal(s.grading);
            if (total === null || total === 100) return null;
            return (
              <p className="small muted" style={{ margin: 0 }}>
                These weights add to {total}%, as the syllabus lists them.
                {c.official?.grading_breakdown ? ` The Registrar lists: ${c.official.grading_breakdown}.` : ""}
              </p>
            );
          })()}
          {s.exam_notes && (
            <div className="syl-exams">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
              <div>
                <p className="syl-exams__title">Exams</p>
                <p className="small" style={{ margin: 0 }}>{s.exam_notes}</p>
              </div>
            </div>
          )}
        </div>
        {s.assignments.length > 0 && (
          <div className="gso-card syl-card">
            <div className="stack" style={{ gap: 2 }}>
              <h3 className="heading-3" style={{ margin: 0 }}>Assignments</h3>
              <p className="small muted" style={{ margin: 0 }}>{assignmentSummary(s.assignments)}</p>
            </div>
            <AssignmentList assignments={s.assignments} />
          </div>
        )}
      </div>
      <div className="two-col">
        <div className="gso-card">
          <h3 className="heading-3" style={{ margin: 0 }}>Policies</h3>
          {policies.map(([k, v]) => (
            <p key={k} className="small" style={{ margin: 0 }}><strong>{k}:</strong> {v}</p>
          ))}
        </div>
        <div className="gso-card">
          <h3 className="heading-3" style={{ margin: 0 }}>Preparation</h3>
          <p className="small" style={{ margin: 0 }}>Reading load: <strong>{loadLevel[s.reading_load]}</strong></p>
          {s.prep_note && <p className="small muted" style={{ margin: 0 }}>{s.prep_note}</p>}
        </div>
      </div>
      {s.sessions.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <h3 className="heading-3" style={{ margin: 0 }}>Sessions</h3>
          <ol className="sessions">
            {s.sessions.map((x, i) => <li key={i}><span>{x.label}</span><span>{x.topic}</span></li>)}
          </ol>
        </div>
      )}
      {s.learning_goals.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <h3 className="heading-3" style={{ margin: 0 }}>You&apos;ll learn to</h3>
          <ul className="list">{s.learning_goals.map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
      )}
      <p className="tiny muted" style={{ margin: 0 }}>Facts extracted by AI from the syllabus posted on MyGSB. The syllabus for your section is the final word.</p>
    </section>
  );
}
