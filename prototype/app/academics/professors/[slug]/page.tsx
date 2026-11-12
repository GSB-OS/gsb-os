import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getProfessor, getProfessors } from "@/lib/academics/professor-data";
import {
  QUARTERS, listWords, plural, pooledDistribution, quarterLabel,
  type CourseRef, type ProfessorDetail, type ProfessorEvaluation,
} from "@/lib/academics/professors";
import { Distribution, ScoreRing } from "@/components/academics/visuals";
import styles from "../professors.module.css";

export async function generateStaticParams() {
  const profs = await getProfessors();
  return profs.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/academics/professors/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProfessor(slug);
  return { title: p ? p.name : "Professor not found" };
}

export default function ProfessorPage({ params }: PageProps<"/academics/professors/[slug]">) {
  // Await params inside Suspense so navigation can show the shell instantly.
  return (
    <Suspense fallback={<p className="muted" style={{ marginTop: "var(--space-7)" }}>Loading professor…</p>}>
      <ProfessorBody params={params} />
    </Suspense>
  );
}

function CourseLink({ c }: { c: CourseRef }) {
  return c.slug ? <Link className="gso-link" href={`/academics/courses/${c.slug}`}>{c.code}</Link> : <>{c.code}</>;
}

async function ProfessorBody({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getProfessor(slug);
  if (!p) notFound();

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> / <Link className="gso-link" href="/academics/professors">Professors</Link> / {p.name}
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">PROFESSOR</p>
          <h1 className="gso-pagehead__title">{p.name}</h1>
          {!p.full_name_known && (
            <p className="gso-pagehead__lede">
              Listed in the course evaluations as {p.aliases.join(" or ")}. No full name in the 2026-27 course listings matches.
            </p>
          )}
          <div className="row" style={{ marginTop: "var(--space-3)" }}>
            {p.quarters_2026_27.length > 0
              ? <>
                  <span className="small muted">Teaching in</span>
                  {p.quarters_2026_27.map((q) => <span key={q} className="gso-chip gso-chip--plain gso-chip--success">{quarterLabel(q)}</span>)}
                </>
              : <span className="gso-chip gso-chip--plain gso-chip--muted">Not teaching in 2026-27</span>}
            {p.sponsor_390.length > 0 && <span className="gso-chip gso-chip--plain gso-chip--info">GSBGEN 390 sponsor</span>}
          </div>
        </div>
      </div>

      <div className={styles.facts}>
        <div className="stat"><div className="stat__value">{p.courses_2026_27.length}</div><div className="stat__label">Courses in 2026-27</div></div>
        <div className="stat"><div className="stat__value">{p.eval_courses}</div><div className="stat__label">Courses evaluated</div></div>
        <div className="stat"><div className="stat__value">{p.eval_terms}</div><div className="stat__label">Evaluated course terms</div></div>
        <div className="stat"><div className="stat__value">{p.comment_count.toLocaleString("en-US")}</div><div className="stat__label">Written comments</div></div>
      </div>

      <TeachingNow p={p} />
      <Ratings p={p} />
      <Sponsor p={p} />
      <History p={p} />

      <section className="section" aria-labelledby="reviews">
        <h2 id="reviews" className="heading-2">Student reviews on GSB OS <span className="badge-placeholder" style={{ marginLeft: "var(--space-2)", verticalAlign: "middle" }}>Placeholder</span></h2>
        <div className="gso-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" /></svg>
          <p className="gso-empty__title">Reviews arrive once sign-in is live</p>
          <p className="gso-empty__body">
            You&apos;ll be able to rate the courses you took with {p.name} from 1 to 5 stars once the shared Stanford sign-in is ready.
            Until then, the scores above are the official GSB evaluations.
          </p>
        </div>
      </section>

      <p className="tiny muted" style={{ marginTop: "var(--space-6)", maxWidth: "var(--reading-max)" }}>
        Courses for 2026-27 come from ExploreCourses, past terms from MyGSB, and scores from the official GSB course evaluations,
        averaged per course and term. No individual student&apos;s responses are shown.
      </p>
    </>
  );
}

function TeachingNow({ p }: { p: ProfessorDetail }) {
  const quarters = QUARTERS.filter((q) => p.quarters_2026_27.includes(q));
  return (
    <section className="section" aria-labelledby="now">
      <h2 id="now" className="heading-2">Courses in 2026-27</h2>
      {quarters.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>No courses listed for {p.name} in 2026-27.</p>
      ) : (
        <div className={styles.quarters}>
          {quarters.map((q) => (
            <div key={q} className="gso-card">
              <h3 className="heading-3" style={{ margin: 0 }}>{quarterLabel(q)}</h3>
              <ul className={styles.quarterList}>
                {p.teaching_2026_27.filter((c) => c.quarters.includes(q)).map((c) => (
                  <li key={c.code}>
                    <span className="gso-code"><CourseLink c={c} /></span>
                    <span className={`small ${styles.courseTitle}`}>{c.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ScoreBar({ v }: { v: number | null }) {
  if (v === null) return <>–</>;
  return (
    <span className={styles.bar} title={`${v.toFixed(2)} / 5`}>
      <span className="dim__track"><span className="dim__fill" style={{ display: "block", width: `${(v / 5) * 100}%` }} /></span>
      {v.toFixed(1)}
    </span>
  );
}

/** Mean teaching score per course, for the by-course bars. */
function teachingByCourse(evals: ProfessorEvaluation[]) {
  const groups = new Map<string, ProfessorEvaluation[]>();
  for (const e of evals) groups.set(e.code, [...(groups.get(e.code) ?? []), e]);
  return [...groups.entries()].map(([code, rows]) => {
    const xs = rows.map((r) => r.teaching).filter((x): x is number => x !== null);
    return { code, title: rows[0].title, terms: rows.length, teaching: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null };
  });
}

function Ratings({ p }: { p: ProfessorDetail }) {
  if (p.evaluations.length === 0) {
    return (
      <section className="section" aria-labelledby="ratings">
        <h2 id="ratings" className="heading-2">Ratings across their courses</h2>
        <div className="gso-alert gso-alert--info" role="status">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v4h1" /></svg>
          <div>
            <p className="gso-alert__title">No official evaluations yet</p>
            <p className="gso-alert__body">MyGSB has no evaluations for {p.name} from Autumn 2024 to Spring 2026. That usually means they&apos;re new to the GSB, teach PhD courses, or teach Autumn core, which MyGSB doesn&apos;t show to MBA2s.</p>
          </div>
        </div>
      </section>
    );
  }
  const dims = [["Content", "content"], ["Teaching", "teaching"], ["Learning", "learning"]] as const;
  const byCourse = teachingByCourse(p.evaluations);
  const rows = [...p.evaluations].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  return (
    <section className="section" aria-labelledby="ratings">
      <h2 id="ratings" className="heading-2">Ratings across their courses</h2>
      <div className={styles.ratings}>
        <div className={`stat ${styles.overall}`}>
          <ScoreRing value={p.rating.teaching} size={96} label="Teaching score" />
          <div>
            <div className="stat__label">Teaching</div>
            <div className="small muted">Average of {plural(p.eval_terms, "evaluated course term")}</div>
          </div>
        </div>
        {dims.map(([label, key]) => (
          <div className="stat stack" key={key} style={{ gap: "var(--space-2)" }}>
            <div className={styles.dimHead}>
              <span className="stat__label">{label}</span>
              <span className={`heading-2 ${styles.dimValue}`}>{p.rating[key]?.toFixed(1) ?? "–"}</span>
            </div>
            <Distribution pcts={pooledDistribution(p.evaluations, key)} label={label} />
          </div>
        ))}
      </div>

      {byCourse.length > 1 && (
        <div className="gso-card">
          <h3 className="heading-3" style={{ margin: 0 }}>Teaching score by course</h3>
          <div className="hbars">
            {byCourse.map((c) => (
              <div className="hbar" key={c.code} title={`${c.code} ${c.title}: ${c.teaching?.toFixed(2) ?? "no score"} / 5 over ${plural(c.terms, "term")}`}>
                <span className="gso-code">{c.code}</span>
                <div className="hbar__track"><div className="hbar__fill" style={{ width: `${((c.teaching ?? 0) / 5) * 100}%`, background: "var(--rating)" }} /></div>
                <span className="hbar__value">{c.teaching?.toFixed(1) ?? "–"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>COURSE</th><th>TERM</th><th>CONTENT</th><th>TEACHING</th><th>LEARNING</th><th>COMMENTS</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.code + e.term}>
                <td><CourseLink c={e} /> <span className="muted">{e.title}</span></td>
                <td>{e.term}</td>
                <td className="num"><ScoreBar v={e.content} /></td>
                <td className="num"><ScoreBar v={e.teaching} /></td>
                <td className="num"><ScoreBar v={e.learning} /></td>
                <td className="num">{e.comments}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny muted" style={{ margin: 0 }}>
        Scores run from 1 to 5. The bars above pool every term, weighted by the number of written comments.
      </p>
    </section>
  );
}

function Sponsor({ p }: { p: ProfessorDetail }) {
  return (
    <section className="section" aria-labelledby="gsbgen390">
      <h2 id="gsbgen390" className="heading-2">Independent study</h2>
      <p style={{ margin: 0, maxWidth: "var(--reading-max)" }}>
        {p.sponsor_390_terms.length > 0
          ? <>Sponsors <Link className="gso-link" href="/academics/courses/gsbgen-390">GSBGEN 390</Link> independent study in {listWords(p.sponsor_390_terms)}.</>
          : <>Not listed as a <Link className="gso-link" href="/academics/courses/gsbgen-390">GSBGEN 390</Link> sponsor in 2026-27.</>}
      </p>
    </section>
  );
}

function History({ p }: { p: ProfessorDetail }) {
  if (p.history_2024_26.length === 0) return null;
  return (
    <section className="section" aria-labelledby="history">
      <h2 id="history" className="heading-2">Taught in 2024-26</h2>
      <ul className="list" style={{ paddingLeft: 0, listStyle: "none" }}>
        {p.history_2024_26.map((c) => (
          <li key={c.code} className="small">
            <span className="gso-code"><CourseLink c={c} /></span> {c.title} <span className="muted">· {c.terms.join(", ")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
