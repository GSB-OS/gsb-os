import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getAtsCourse, getAtsIndex } from "@/lib/academics/ats-data";
import { CARTA_URL, EXPLORE_COURSES_URL, plural, quarterLabel, type AtsTerm } from "@/lib/academics/ats";
import { ScoreRing } from "@/components/academics/visuals";
import { CartaNote, UnitsNote } from "../Notes";
import s from "../ats.module.css";

export async function generateStaticParams() {
  const { courses } = await getAtsIndex();
  return courses.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/academics/across-the-street/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = await getAtsCourse(slug);
  return { title: c ? `${c.code} ${c.title}` : "Course not found" };
}

const list = (xs: string[]) => new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(xs);

export default function AtsCoursePage({ params }: PageProps<"/academics/across-the-street/[slug]">) {
  // Await params inside Suspense so navigation can show the shell instantly.
  return (
    <Suspense fallback={<p className="muted" style={{ marginTop: "var(--space-7)" }}>Loading course…</p>}>
      <AtsCourseBody params={params} />
    </Suspense>
  );
}

async function AtsCourseBody({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [c, index] = await Promise.all([getAtsCourse(slug), getAtsIndex()]);
  if (!c) notFound();
  const hasCarta = c.rating !== null;

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> /{" "}
        <Link className="gso-link" href="/academics/across-the-street">Across the street</Link> / {c.code}
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">{c.code} · {c.units} {c.units === "1" ? "UNIT" : "UNITS"} · ACROSS THE STREET</p>
          <h1 className="gso-pagehead__title">{c.title}</h1>
          <div className="row" style={{ marginTop: "var(--space-3)" }}>
            {c.quarters.map((q) => <span key={q} className="gso-chip gso-chip--plain gso-chip--muted">{quarterLabel(q)}</span>)}
            {c.counts_toward_degree
              ? <span className="gso-chip gso-chip--plain gso-chip--success">Counts toward the MBA</span>
              : <span className="gso-chip gso-chip--plain gso-chip--danger">Under 100, doesn&apos;t count toward the MBA</span>}
          </div>
          <p className={`small ${s.links}`}>
            <a className="gso-link" href={EXPLORE_COURSES_URL(c.code)}>Search ExploreCourses for {c.code}</a>
            <a className="gso-link" href={CARTA_URL}>Open Carta</a>
          </p>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <div className={s.ringStat}>
            <ScoreRing value={c.rating} label="Carta rating" />
            <div>
              <div className="stat__label">Carta rating</div>
              <p className={`small muted ${s.statSub}`}>
                {hasCarta ? `${plural(c.num_ratings, "rating")}${c.terms.length > 0 ? ` since ${c.terms[c.terms.length - 1].term}` : ""}` : "No ratings yet"}
              </p>
            </div>
          </div>
        </div>
        <div className="stat">
          <div className={s.statValue}>
            <span className="stat__value">{c.hours !== null ? c.hours.toFixed(1) : "–"}</span>
            <span className="stat__label">hours a week</span>
          </div>
          <p className={`small muted ${s.statSub}`}>The typical ATS course takes {index.stats.median_hours.toFixed(1)} hours.</p>
        </div>
        <div className="stat">
          <div className={s.statValue}>
            <span className="stat__value">{c.latest_rating !== null ? c.latest_rating.toFixed(1) : "–"}</span>
            <span className="stat__label">latest term</span>
          </div>
          <p className={`small muted ${s.statSub}`}>
            {c.latest_term ? `${c.latest_term}${c.latest_professors.length ? ` · ${list(c.latest_professors)}` : ""}` : "Not rated on Carta"}
          </p>
        </div>
        <div className="stat">
          <div className="stat__value">{c.gsb_students}</div>
          <p className={`small muted ${s.statSub}`}>
            {c.gsb_students === 1 ? "GSB student" : "GSB students"} took it in {list(c.quarters.map(quarterLabel))}
          </p>
        </div>
      </div>

      <section className="section">
        <UnitsNote />
        <CartaNote />
      </section>

      {!hasCarta ? (
        <section className="section" aria-labelledby="carta">
          <h2 id="carta" className="heading-2">Carta ratings</h2>
          <div className="gso-empty">
            <p className="gso-empty__title">No Carta ratings for this course</p>
            <p className="gso-empty__body">
              Carta has no ratings for it. Most Law School courses aren&apos;t rated on Carta. Ask the GSB
              students who took it, or check ExploreCourses for the description.
            </p>
          </div>
        </section>
      ) : (
        <>
          {c.terms.length > 0 && (
            <section className="section" aria-labelledby="history">
              <h2 id="history" className="heading-2">Rating by term</h2>
              <p className="small muted" style={{ margin: 0 }}>
                Carta&apos;s average rating out of 5 for each term, most recent first, with the number of students who rated it.
              </p>
              {c.shares_carta_with.length > 0 && (
                <p className="small muted" style={{ margin: 0 }}>
                  Cross-listed with{" "}
                  {c.shares_carta_with.map((x, i) => (
                    <span key={x.slug}>
                      {i > 0 ? ", " : ""}
                      <Link className="gso-link" href={`/academics/across-the-street/${x.slug}`}>{x.code}</Link>
                    </span>
                  ))}
                  , so the Carta ratings are the same on each page.
                </p>
              )}
              <RatingHistory terms={c.terms} />
            </section>
          )}

          {c.terms.length > 0 && (
            <section className="section" aria-labelledby="professors">
              <h2 id="professors" className="heading-2">Professors by term</h2>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>TERM</th><th>PROFESSOR</th><th>RATING</th><th>RATINGS</th></tr></thead>
                  <tbody>
                    {c.terms.flatMap((t) => t.professors.map((p) => (
                      <tr key={t.term + p.name}>
                        <td>{t.term}</td><td>{p.name}</td>
                        <td className="num">{p.rating.toFixed(1)}</td><td className="num">{p.n}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="section" aria-labelledby="reviews">
            <h2 id="reviews" className="heading-2">Student reviews</h2>
            <div className="gso-empty">
              <p className="gso-empty__title">Written reviews aren&apos;t here yet</p>
              <p className="gso-empty__body">
                Carta reviews will show here once GSB OS has Stanford sign-in. Until then, read them on Carta.
              </p>
              <a className="gso-btn gso-btn--secondary" href={CARTA_URL}>Open Carta</a>
            </div>
          </section>
        </>
      )}
    </>
  );
}

/** One bar per term on the 0-5 scale, with the value and number of ratings as text. */
function RatingHistory({ terms }: { terms: AtsTerm[] }) {
  return (
    <div className={s.history} role="list" aria-label="Carta rating by term">
      {terms.map((t) => {
        if (t.rating === null) return null;
        const label = `${t.term}: ${t.rating.toFixed(2)} out of 5 from ${plural(t.n, "rating")}${t.professors.length ? `, ${list(t.professors.map((p) => p.name))}` : ""}`;
        return (
          <div key={t.term} className={s.historyRow} role="listitem" aria-label={label}>
            <span className="small">{t.term}</span>
            <div className={s.historyTrack} title={label}>
              <div className={s.historyFill} style={{ width: `${(t.rating / 5) * 100}%` }} />
            </div>
            <span className={`small ${s.historyValue}`}>{t.rating.toFixed(1)}</span>
            <span className={`tiny muted ${s.historyCount}`}>{plural(t.n, "rating")}</span>
          </div>
        );
      })}
    </div>
  );
}
