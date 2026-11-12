"use client";

import { useState } from "react";
import { nextReviewCount, plural, REVIEWS_STEP } from "@/lib/academics/ats";
import s from "../ats.module.css";

/** Shows the first reviews, then more from the same static list on request. */
export default function Reviews({ reviews, total }: { reviews: { term: string; text: string }[]; total: number }) {
  const [shown, setShown] = useState(Math.min(REVIEWS_STEP, reviews.length));
  const next = nextReviewCount(shown, reviews.length);

  return (
    <div className="stack">
      <ul className={s.reviews}>
        {reviews.slice(0, shown).map((r, i) => (
          <li key={i} className={s.review}>
            <span className="tiny muted">{r.term}</span>
            <p className={s.reviewText}>{r.text}</p>
          </li>
        ))}
      </ul>
      <p className="small muted" aria-live="polite" style={{ margin: 0 }}>
        Showing {shown} of {plural(total, "review")}, most recent first.
        {total > reviews.length && shown === reviews.length ? " Read the rest on Carta." : ""}
      </p>
      {next > shown && (
        <button type="button" className={`gso-btn gso-btn--secondary ${s.more}`} onClick={() => setShown(next)}>
          Show {plural(next - shown, "more review")}
        </button>
      )}
    </div>
  );
}
