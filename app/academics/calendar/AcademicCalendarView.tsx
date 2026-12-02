"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  CATEGORIES, CATEGORY_FILTER_LABEL, CATEGORY_LABEL, buildMonths, dayOfMonth, filterDates, formatDate, formatRange,
  currentQuarter, isDeadline, localTodayISO, monthShort, relativeLabel, weekday, type CalendarDate, type Category, type Quarter,
  type TimelineDay,
} from "@/lib/academics/calendar";
import { buildIcs } from "@/lib/academics/ics";
import s from "./page.module.css";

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
  const [downloaded, setDownloaded] = useState<{ quarter: string; text: string } | null>(null);

  const shown = useMemo(() => filterDates(dates, quarter, cats), [dates, quarter, cats]);
  const visibleQuarters = quarter === "all" ? quarters : quarters.filter((q) => q.id === quarter);

  const toggle = (c: Category) => {
    setDownloaded(null);
    setCats((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  };
  const clear = () => { setCats(new Set()); setDownloaded(null); };

  /** Downloads one quarter's listed dates as an .ics file. */
  const download = (q: Quarter, list: CalendarDate[]) => {
    const file = `gsb-academic-calendar-${q.id}.ics`;
    const ics = buildIcs(list, quarters, { stamp: new Date(), calendarName: `GSB academic calendar, ${q.label}` });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setDownloaded({ quarter: q.id, text: `Downloaded ${file}. Open it to add ${plural(list.length, "date", "dates")} to your calendar.` });
  };

  return (
    <>
      <section className="section" aria-labelledby="all-dates" style={{ marginTop: 0 }}>
        <div className={s.quarterHead}>
          <h2 id="all-dates" className="heading-2">Dates by quarter</h2>
          {today && <p className="small muted" style={{ margin: 0 }}>Today is {formatDate(today)}</p>}
        </div>
        <div className={s.seg} role="group" aria-label="Quarter">
          {quarters.map((q) => (
            <button key={q.id} type="button" className={s.segBtn} aria-pressed={quarter === q.id}
              onClick={() => { setQuarter(q.id); setDownloaded(null); }}>{q.label}</button>
          ))}
          <button type="button" className={s.segBtn} aria-pressed={quarter === "all"}
            onClick={() => { setQuarter("all"); setDownloaded(null); }}>All of 2026-27</button>
        </div>
        <Legend />
      </section>

      {visibleQuarters.map((q) => (
        <QuarterBlock key={q.id} q={q} all={dates} shown={shown.filter((d) => d.quarter === q.id)} today={today}
          cats={cats} onToggle={toggle} onClear={clear} onDownload={download}
          downloaded={downloaded?.quarter === q.id ? downloaded.text : null} />
      ))}
    </>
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

function QuarterBlock({ q, all, shown, today, cats, onToggle, onClear, onDownload, downloaded }: {
  q: Quarter; all: CalendarDate[]; shown: CalendarDate[]; today: string | null;
  cats: ReadonlySet<Category>; onToggle: (c: Category) => void; onClear: () => void;
  onDownload: (q: Quarter, list: CalendarDate[]) => void; downloaded: string | null;
}) {
  const id = `q-${q.id}`;
  const filtered = cats.size > 0;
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

          <fieldset className={s.show}>
            <legend className={s.showLabel}>Show only</legend>
            <div className={s.showChips}>
              {CATEGORIES.map((c) => (
                <button key={c} type="button" className={s.showChip} aria-pressed={cats.has(c)} onClick={() => onToggle(c)}>
                  <span className={s.showMark} data-cat={c} aria-hidden="true" />{CATEGORY_FILTER_LABEL[c]}
                </button>
              ))}
              {filtered && <button type="button" className="gso-btn gso-btn--ghost gso-btn--sm" onClick={onClear}>Show all</button>}
            </div>
          </fieldset>

          {shown.length === 0 ? (
            <p className="small muted" style={{ margin: "var(--space-3) 0 0" }}>
              {filtered ? `No dates in ${q.label} match what you picked.` : `No dates listed for ${q.label}.`}
            </p>
          ) : (
            <DateGroups shown={shown} today={today} />
          )}

          <div className={s.addCal}>
            <button type="button" className="gso-btn gso-btn--primary" onClick={() => onDownload(q, shown)} disabled={shown.length === 0}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4" />
              </svg>
              Add {filtered ? "these dates" : `${q.label} dates`} to my calendar
            </button>
            <p className="small muted" style={{ margin: 0 }}>
              Downloads the {plural(shown.length, "date", "dates")} listed above as one file. Open it to add them to Google Calendar, Outlook or Apple Calendar.
            </p>
            {downloaded && <p className="small" role="status" style={{ margin: 0 }}>{downloaded}</p>}
          </div>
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
