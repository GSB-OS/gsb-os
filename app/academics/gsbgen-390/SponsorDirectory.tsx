"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { QUARTERS_390, QUARTER_LABEL, filterSponsors, professorCount, professorHref, type Quarter390, type Sponsor } from "@/lib/academics/gsbgen390";
import styles from "./page.module.css";

type QuarterFilter = Quarter390 | "All";

export default function SponsorDirectory({ sponsors, professorSlugs }: { sponsors: Sponsor[]; professorSlugs: string[] }) {
  const known = useMemo(() => new Set(professorSlugs), [professorSlugs]);
  const [query, setQuery] = useState("");
  const [quarter, setQuarter] = useState<QuarterFilter>("All");
  const shown = useMemo(() => filterSponsors(sponsors, query, quarter), [sponsors, query, quarter]);

  return (
    <div className="stack">
      <div className="filters" role="search">
        <div className="filters__row">
          <label className="gso-label" htmlFor="sponsor-q" style={{ position: "absolute", left: -9999 }}>Search sponsors</label>
          <input id="sponsor-q" className="gso-input" placeholder="Search by name" value={query}
            onChange={(e) => setQuery(e.target.value)} />
          <div className={styles.tabsWrap}>
            <div className="gso-tabs" role="tablist" aria-label="Quarter">
              {(["All", ...QUARTERS_390] as QuarterFilter[]).map((q) => (
                <button key={q} type="button" role="tab" aria-selected={quarter === q} onClick={() => setQuarter(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="small muted" aria-live="polite" style={{ margin: 0 }}>
        {shown.length === sponsors.length
          ? professorCount(sponsors.length)
          : `${shown.length} of ${professorCount(sponsors.length)}`}
        {quarter !== "All" && ` sponsor in ${QUARTER_LABEL[quarter]}`}
      </p>

      {shown.length === 0 ? (
        <div className="gso-empty">
          <p className="gso-empty__title">No professors match</p>
          <p className="gso-empty__body">Check the spelling, or look in all quarters.</p>
          <button className="gso-btn gso-btn--secondary" type="button" onClick={() => { setQuery(""); setQuarter("All"); }}>
            Clear search
          </button>
        </div>
      ) : (
        <ul className={styles.sponsors}>
          {shown.map((s) => (
            <li key={s.slug} className={styles.sponsor}>
              <SponsorName sponsor={s} known={known} />
              <span className="row">
                {s.quarters.map((q) => (
                  <span key={q} className="gso-chip gso-chip--plain gso-chip--muted">{q}</span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SponsorName({ sponsor, known }: { sponsor: Sponsor; known: ReadonlySet<string> }) {
  const href = professorHref(sponsor.slug, known);
  if (href) return <Link className={`gso-link ${styles.sponsorName}`} href={href}>{sponsor.name}</Link>;
  return <span className={styles.sponsorName}>{sponsor.name}</span>;
}
