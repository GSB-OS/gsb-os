import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getCourses, isAcademicsDataMissing } from "@/lib/academics/data";
import { ratingsBySlug, type StudentRating } from "@/lib/academics/reviews";
import { getDb } from "@/lib/db/db";
import type { CourseSummary } from "@/lib/academics/types";
import { filtersFromParams } from "@/lib/academics/filters";
import Catalog from "./Catalog";
import DataMissing from "./DataMissing";

export const metadata: Metadata = { title: "Academics" };

// Evaluation scores and comment summaries are Stanford-internal: signed-in students only.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AcademicsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser("/academics");
  // Home links here with ?q= and ?filter=, so the catalog opens already filtered.
  const initialFilters = filtersFromParams(await searchParams);
  let courses: CourseSummary[];
  let studentRatings: Record<string, StudentRating>;
  try {
    courses = await getCourses();
    studentRatings = await ratingsBySlug(await getDb());
  } catch (e) {
    if (isAcademicsDataMissing(e)) return <DataMissing />;
    throw e;
  }
  const rated = courses.filter((c) => c.eval_terms > 0).length;
  const comments = courses.reduce((n, c) => n + c.comment_count, 0);
  const offered = courses.filter((c) => c.offered_2026_27.length > 0).length;

  return (
    <>
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">ACADEMICS</p>
          <h1 className="gso-pagehead__title">Course catalog</h1>
          <p className="gso-pagehead__lede">
            Every MBA course, core and electives, with official evaluation scores, what students say in their comments,
            and how fast each class filled in last year&apos;s lottery.
          </p>
          <p style={{ marginTop: "var(--space-3)" }}>
            <Link className="gso-btn gso-btn--primary" href="/academics/planner">Plan your two years</Link>
          </p>
        </div>
        <div className="gso-pagehead__actions">
          <Link className="gso-btn gso-btn--secondary" href="/academics/gsbgen-390">Plan an independent study</Link>
          <Link className="gso-btn gso-btn--secondary" href="/academics/calendar">Academic calendar</Link>
          <Link className="gso-btn gso-btn--secondary" href="/academics/across-the-street">Across-the-street courses</Link>
          <Link className="gso-btn gso-btn--secondary" href="/academics/professors">Browse professors</Link>
        </div>
      </div>
      <div className="stats" style={{ marginBottom: "var(--space-5)" }}>
        <div className="stat"><div className="stat__value">{courses.length}</div><div className="stat__label">MBA courses</div></div>
        <div className="stat"><div className="stat__value">{offered}</div><div className="stat__label">Offered in 2026-27</div></div>
        <div className="stat"><div className="stat__value">{rated}</div><div className="stat__label">With official evaluations</div></div>
        <div className="stat"><div className="stat__value">{comments.toLocaleString("en-US")}</div><div className="stat__label">Student comments analyzed</div></div>
      </div>
      {/* The key resets the filters when a link changes ?q= or ?filter= on this page. */}
      <Catalog key={JSON.stringify(initialFilters)} courses={courses} studentRatings={studentRatings} initialFilters={initialFilters} />
    </>
  );
}
