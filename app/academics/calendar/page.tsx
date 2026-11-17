import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getAcademicCalendar } from "@/lib/academics/static-data";
import { formatDateWithYear } from "@/lib/academics/calendar";
import AcademicCalendarView from "./AcademicCalendarView";

export const metadata: Metadata = { title: "Academic calendar" };

// Signed-in students only, so each page renders per request.
export const dynamic = "force-dynamic";

export default async function AcademicCalendarPage() {
  await requireUser("/academics/calendar");
  const cal = await getAcademicCalendar();

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> / Academic calendar
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">ACADEMICS · 2026-27</p>
          <h1 className="gso-pagehead__title">Academic calendar</h1>
          <p className="gso-pagehead__lede">
            First and last days, add/drop and Pass-Fail deadlines, exams and breaks for every quarter of 2026-27.
          </p>
        </div>
      </div>

      <div className="gso-alert gso-alert--info" role="note" style={{ marginBottom: "var(--space-6)" }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v4h1" /></svg>
        <div>
          <p className="gso-alert__title">Check MyGSB before you rely on a date</p>
          <p className="gso-alert__body">
            These dates come from MyGSB&apos;s 2026-27 academic calendar, accurate as of {formatDateWithYear(cal.accurate_as_of)},
            and can change. Add/drop and Pass-Fail deadlines also vary by course, so check MyGSB for yours.
          </p>
        </div>
      </div>

      <AcademicCalendarView quarters={cal.quarters} dates={cal.dates} />
    </>
  );
}
