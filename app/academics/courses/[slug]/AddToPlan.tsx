"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SLOTS, parseInbox, planStorageKeys, slotShort, type SlotId } from "@/lib/academics/planner";

/** Queues the course for the planner, which adds it on its next load. Stays in this browser, under this student's key. */
export default function AddToPlan({ code, offered, userId }: { code: string; offered: string[]; userId: number }) {
  const first = SLOTS.find((s) => s.year === 2 && offered.includes(s.quarter)) ?? SLOTS.find((s) => s.id === "W2")!;
  const [slot, setSlot] = useState<SlotId>(first.id);
  const [done, setDone] = useState<string | null>(null);
  // The button goes away once the course is added, so move focus to the message
  // that replaces it instead of dropping it on the page.
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (done) message.current?.focus(); }, [done]);

  const add = () => {
    try {
      const key = planStorageKeys(userId).inbox;
      const inbox = parseInbox(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify([...inbox, { code, slot }]));
      setDone(slotShort(slot));
    } catch {
      setDone("error");
    }
  };

  if (done === "error") {
    return <p ref={message} tabIndex={-1} className="gso-error" role="alert">Your browser blocked saving the plan. Add the course from the planner instead.</p>;
  }
  if (done) {
    return (
      <p ref={message} tabIndex={-1} className="small" role="status">
        Added to {done}. <Link className="gso-link" href="/academics/planner">Open the planner</Link>
      </p>
    );
  }
  return (
    <div className="row">
      <label htmlFor="add-slot" className="sr-only">Quarter</label>
      <select id="add-slot" className="gso-select plan-mini" value={slot} onChange={(e) => setSlot(e.target.value as SlotId)}>
        {SLOTS.map((s) => (
          <option key={s.id} value={s.id}>{slotShort(s.id)}{offered.includes(s.quarter) ? "" : " (not offered)"}</option>
        ))}
      </select>
      <button type="button" className="gso-btn gso-btn--secondary gso-btn--sm" onClick={add}>Add to plan</button>
    </div>
  );
}
