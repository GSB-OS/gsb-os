"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  CATEGORIES, CATEGORY_FILTER_LABEL, CATEGORY_LABEL, buildMonths, dayOfMonth, filterDates, formatDate, formatRange,
  currentQuarter, isDeadline, localTodayISO, monthShort, relativeLabel, upcoming, weekday, type CalendarDate, type Category, type Quarter,
  type TimelineDay,
} from "@/lib/academics/calendar";
import { buildIcs } from "@/lib/academics/ics";
import s from "./page.module.css";

const CHIP: Record<Category, string> = {
  first_last_day: "gso-chip--success",
  gsb_deadline: "gso-chip--danger",
  university_deadline: "gso-chip--danger",
  exams: "gso-chip--info",
  no_classes: "gso-chip--muted",
  irregular: "gso-chip--muted",
  program: "gso-chip--muted",
};
const KIND_LABEL = { class: "Class day", no_classes: "No classes", exams: "Exams", off: "No classes scheduled" } as const;
const WEEKDAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// "Today" is the student's local date, which the server can't know. The server
// snapshot is null, and the browser reads its own local date right after hydration.
const noSubscribe = () => () => {};
function useToday(): string | null {
  return useSyncExternalStore(noSubscribe, () => localTodayISO(new Date()), () => null);
}

export default function AcademicCalendarView({ quarters, dates }: { quarters: Quarter[]; dates: CalendarDate[] }) {
  const today = useToday();
  // Opens on the quarter we're in (user test, issue #110) until the student picks one.
  const [picked, setQuarter] = useState<string | null>(null);
  const quarter = picked ?? (today ? currentQuarter(quarters, today)?.id ?? "all" : "all");
  const [cats, setCats] = useState<ReadonlySet<Category>>(new Set());
  const [downloaded, setDownloaded] = useState<string | null>(null);

  const shown = useMemo(() => filterDates(dates, quarter, cats), [dates, quarter, cats]);
  const visibleQuarters = quarter === "all" ? quarters : quarters.filter((q) => q.id === quarter);
  const quarterLabel = quarters.find((q) => q.id === quarter)?.label;

  const toggle = (c: Category) => {
    setDownloaded(null);
    setCats((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  };
  const reset = () => { setCats(new Set()); setQuarter("all"); setDownloaded(null); };

  const download = () => {
    const name = quarterLabel ? `GSB academic calendar, ${quarterLabel}` : "GSB academic calendar 2026-27";
    const file = `gsb-academic-calendar-${quarter === "all" ? "2026-27" : quarter}.ics`;
    const ics = buildIcs(shown, quarters, { stamp: new Date(), calendarName: name });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setDownloaded(`Downloaded ${file} with ${plural(shown.length, "date", "dates")}. Open it to add them to your calendar.`);
  };

  return (
    <>
      <ComingUp dates={dates} quarters={quarters} today={today} />

      <section className="section" aria-labelledby="all-dates">
        <h2 id="all-dates" className="heading-2">Dates by quarter</h2>
        <div className="filters">
          <div className={s.controls}>
            <div className={s.seg} role="group" aria-label="Quarter">
              {quarters.map((q) => (
                <button key={q.id} type="button" className={s.segBtn} aria-pressed={quarter === q.id}
                  onClick={() => { setQuarter(q.id); setDownloaded(null); }}>{q.label}</button>
              ))}
              <button type="button" className={s.segBtn} aria-pressed={quarter === "all"}
                onClick={() => { setQuarter("all"); setDownloaded(null); }}>All of 2026-27</button>
            </div>
            <button type="button" className="gso-btn gso-btn--primary" onClick={download} disabled={shown.length === 0}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4" />
              </svg>
              Add to calendar
            </button>
          </div>
          <div className="filters__row" role="group" aria-label="Categories">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className="toggle" aria-pressed={cats.has(c)} onClick={() => toggle(c)}>
                {CATEGORY_FILTER_LABEL[c]}
              </button>
            ))}
            {cats.size > 0 && (
              <button type="button" className="gso-btn gso-btn--ghost gso-btn--sm" onClick={() => { setCats(new Set()); setDownloaded(null); }}>
                Show all categories
              </button>
            )}
          </div>
          <p className="small muted" style={{ margin: 0 }} aria-live="polite">
            {shown.length === 0
              ? "No dates to add. Turn on a category or pick another quarter."
              : `Showing ${plural(shown.length, "date", "dates")}${quarterLabel ? ` in ${quarterLabel}` : ""}. Add to calendar downloads them as an .ics file for Google Calendar, Outlook or Apple Calendar.`}
          </p>
          {downloaded && <p className="small" role="status" style={{ margin: 0 }}>{downloaded}</p>}
        </div>

        <Legend />
      </section>

      {shown.length === 0 ? (
        <div className="gso-empty" style={{ marginTop: "var(--space-6)" }}>
          <p className="gso-empty__title">No dates match</p>
          <p className="gso-empty__body">Turn off a category filter, or pick all quarters to see every date in 2026-27.</p>
          <button className="gso-btn gso-btn--secondary" type="button" onClick={reset}>Show all dates</button>
        </div>
      ) : (
        visibleQuarters.map((q) => (
          <QuarterBlock key={q.id} q={q} all={dates} shown={shown.filter((d) => d.quarter === q.id)} today={today} filtered={cats.size > 0} />
        ))
      )}
    </>
  );
}

function ComingUp({ dates, quarters, today }: { dates: CalendarDate[]; quarters: Quarter[]; today: string | null }) {
  const next = today ? upcoming(dates, today, 4) : [];
  const label = new Map(quarters.map((q) => [q.id, q.label]));
  return (
    <section className="section" aria-labelledby="coming-up" style={{ marginTop: 0 }}>
      <div className={s.quarterHead}>
        <h2 id="coming-up" className="heading-2">Coming up</h2>
        {today && <p className="small muted" style={{ margin: 0 }}>Today is {formatDate(today)}</p>}
      </div>
      {today === null ? (
        <p className="small muted" style={{ margin: 0 }}>Checking today&apos;s date to find the next dates.</p>
      ) : next.length === 0 ? (
        <div className="gso-empty">
          <p className="gso-empty__title">No more dates in 2026-27</p>
          <p className="gso-empty__body">The 2026-27 academic calendar is over. Check MyGSB for next year&apos;s dates.</p>
        </div>
      ) : (
        <ol className={s.upcoming}>
          {next.map((d) => (
            <li key={d.id}>
              <div className="gso-card">
                <p className={s.when}>{relativeLabel(d, today)}</p>
                <p className={s.event}>{d.event}</p>
                <p className={s.date}>{formatRange(d.start, d.end)} · {label.get(d.quarter)}</p>
                <div className="gso-card__footer">
                  <span className={`gso-chip gso-chip--plain ${CHIP[d.category]}`}>{CATEGORY_LABEL[d.category]}</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Legend() {
  return (
    <ul className={s.legend} aria-label="Calendar key">
      <li><span className={`${s.swatch} ${s.cell}`} data-kind="class" />Class day</li>
      <li><span className={`${s.swatch} ${s.cell}`} data-kind="no_classes" />No classes</li>
      <li><span className={`${s.swatch} ${s.cell}`} data-kind="exams" />Exams</li>
      <li><span className={`${s.swatch} ${s.cell}`} data-kind="off" />Weekend or no classes scheduled</li>
      <li><span className={s.swatch}><span className={s.deadline} /></span>Deadline</li>
      <li><span className={s.swatch}><span className={s.marker} /></span>Other date</li>
      <li><span className={`${s.swatch} ${s.cell}`} data-today="true" />Today</li>
    </ul>
  );
}

function QuarterBlock({ q, all, shown, today, filtered }: {
  q: Quarter; all: CalendarDate[]; shown: CalendarDate[]; today: string | null; filtered: boolean;
}) {
  const id = `q-${q.id}`;
  return (
    <section className={s.quarter} aria-labelledby={id}>
      <div className={s.quarterHead}>
        <h2 id={id} className="heading-2">{q.label}</h2>
        <p className="small muted" style={{ margin: 0 }}>
          {q.class_start && q.class_end
            ? `Classes ${formatRange(q.class_start, q.class_end)}`
            : `Starts ${formatDate(q.start)}. The rest of ${q.label} isn't in the 2026-27 calendar.`}
        </p>
      </div>
      <div className={s.quarterBody}>
      {q.class_start && q.class_end && <Months q={q} dates={all} today={today} />}
      <div className={s.datesPanel}>
      <h3 className={s.datesTitle}>Dates in {q.label}</h3>
      {shown.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          {filtered ? `No dates in ${q.label} match the categories you picked.` : `No dates listed for ${q.label}.`}
        </p>
      ) : (
        <DateGroups shown={shown} today={today} />
      )}
      </div>
      </div>
    </section>
  );
}

/** The quarter's dates: the next three as date tiles, then the rest still to come, then the ones already past. */
function DateGroups({ shown, today }: { shown: CalendarDate[]; today: string | null }) {
  const ahead = today === null ? shown : shown.filter((d) => d.end >= today);
  const past = today === null ? [] : shown.filter((d) => d.end < today);
  const next = ahead.slice(0, 3);
  const later = ahead.slice(3);
  return (
    <>
      {next.length > 0 && (
        <>
          <p className={s.groupLabel} data-tone="accent">Coming up</p>
          <ol className={s.tiles}>
            {next.map((d) => (
              <li key={d.id}>
                <span className={s.tile} aria-hidden="true">
                  <span className={s.tileMon}>{monthShort(d.start).toUpperCase()}</span>
                  <span className={s.tileDay}>{dayOfMonth(d.start)}</span>
                </span>
                <span className={s.tileText}>
                  <span className={s.tileEvent}>{d.event}</span>
                  <span className={s.tileWhen}>
                    {formatRange(d.start, d.end)}{today ? ` · ${relativeLabel(d, today).toLowerCase()}` : ""} · {CATEGORY_LABEL[d.category]}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      {later.length > 0 && <CompactList label="Later" dates={later} />}
      {past.length > 0 && <CompactList label="Earlier" dates={past} muted />}
    </>
  );
}

function CompactList({ label, dates, muted }: { label: string; dates: CalendarDate[]; muted?: boolean }) {
  return (
    <>
      <p className={s.groupLabel}>{label}</p>
      <ol className={s.compact} data-muted={muted ?? false}>
        {dates.map((d) => (
          <li key={d.id}>
            <span className={s.compactDate}>{formatRange(d.start, d.end).replace(/^[A-Z][a-z]{2}, /, "").replace(/ – [A-Z][a-z]{2}, /, " – ")}</span>
            <span>{d.event}{isDeadline(d.category) && <span className={s.compactTag}> · {CATEGORY_LABEL[d.category]}</span>}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

function dayTitle(d: TimelineDay, today: string | null): string {
  const bits = [formatDate(d.date)];
  if (d.date === today) bits.push("Today");
  const wd = weekday(d.date);
  bits.push(d.kind === "off" && (wd === 0 || wd === 6) ? "Weekend" : KIND_LABEL[d.kind]);
  for (const m of d.markers) bits.push(m.event);
  return bits.join(" · ");
}

/** A short label for a day's first marker, shown inside its calendar cell. The full text is in its title and the list. */
function shortTag(m: { category: Category; event: string }): string {
  if (m.category === "first_last_day") return /^last/i.test(m.event) ? "Last day" : "First day";
  if (m.category === "gsb_deadline" || m.category === "university_deadline") return "Deadline";
  if (m.category === "program") return "Program";
  return "Change";
}

/** The quarter as month calendars, Monday to Sunday across, with each date's marker in its day. */
function Months({ q, dates, today }: { q: Quarter; dates: CalendarDate[]; today: string | null }) {
  const months = useMemo(() => buildMonths(q, dates), [q, dates]);
  return (
    <div className={s.months} role="img"
      aria-label={`${q.label} by month, ${formatDate(q.start)} to ${formatDate(q.end)}. Every date is also in the list beside it.`}>
      {months.map((m) => (
        <div key={m.key} className={s.month}>
          <p className={s.monthName}>{m.label}</p>
          <div className={s.grid}>
            {WEEKDAY_INITIALS.map((w, i) => <span key={`wd${i}`} className={s.wd}>{w}</span>)}
            {m.cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} />;
              const mark = d.markers[0];
              const deadline = d.markers.some((x) => isDeadline(x.category));
              return (
                <span key={d.date} className={s.cell} data-kind={d.kind} data-outside={d.outside} data-today={d.date === today}
                  title={d.outside ? undefined : dayTitle(d, today)}>
                  <span className={s.dom}>{dayOfMonth(d.date)}</span>
                  {mark && !d.outside && (
                    <span className={s.tag}><span className={deadline ? s.deadline : s.marker} />{shortTag(mark)}</span>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
