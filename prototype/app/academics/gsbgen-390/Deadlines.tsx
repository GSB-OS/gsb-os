"use client";

import { useSyncExternalStore } from "react";
import { DEADLINES, QUARTER_LABEL, nextDeadlineIndex } from "@/lib/academics/gsbgen390";
import styles from "./page.module.css";

const noSubscribe = () => () => {};

/**
 * The 2026-27 proposal deadlines. The page is prerendered, so which deadline
 * is next is worked out in the browser. The server render shows the plain list.
 */
export default function Deadlines() {
  const next = useSyncExternalStore(noSubscribe, () => nextDeadlineIndex(DEADLINES, Date.now()), () => null);

  return (
    <ol className={styles.timeline}>
      {DEADLINES.map((d, i) => {
        const passed = next !== null && (next === -1 || i < next);
        const isNext = next === i;
        const state = isNext ? styles.isNext : passed ? styles.isPassed : "";
        return (
          <li key={d.quarter} className={`${styles.timelineItem} ${state}`}>
            <span className={styles.timelineDot} aria-hidden="true" />
            <p className="eyebrow muted" style={{ margin: 0 }}>{QUARTER_LABEL[d.quarter]}</p>
            <p className="heading-3" style={{ margin: 0 }}>{d.when}</p>
            {isNext && <span className="gso-chip gso-chip--plain gso-chip--info">Next deadline</span>}
            {passed && <span className="gso-chip gso-chip--plain gso-chip--muted">Passed</span>}
          </li>
        );
      })}
    </ol>
  );
}
