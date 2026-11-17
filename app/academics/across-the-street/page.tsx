import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getAtsIndex } from "@/lib/academics/static-data";
import AtsCatalog from "./AtsCatalog";
import { CartaNote, UnitsNote } from "./Notes";
import s from "./ats.module.css";

export const metadata: Metadata = { title: "Across-the-street courses" };

// Signed-in students only, so each page renders per request.
export const dynamic = "force-dynamic";

export default async function AcrossTheStreetPage() {
  await requireUser("/academics/across-the-street");
  const { stats, courses } = await getAtsIndex();
  const fmt = (n: number) => n.toLocaleString("en-US");

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> / Across the street
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">ACADEMICS</p>
          <h1 className="gso-pagehead__title">Across-the-street courses</h1>
          <p className="gso-pagehead__lede">
            Every course outside the GSB that MBA and MSx students took in 2024-25, with Carta ratings and hours a week.
          </p>
        </div>
      </div>
      <div className="stats" style={{ marginBottom: "var(--space-5)" }}>
        <div className="stat"><div className="stat__value">{fmt(stats.courses)}</div><div className="stat__label">Courses taken in 2024-25</div></div>
        <div className="stat"><div className="stat__value">{fmt(stats.enrollments)}</div><div className="stat__label">GSB enrollments</div></div>
        <div className="stat"><div className="stat__value">{fmt(stats.with_ratings)}</div><div className="stat__label">With Carta ratings</div></div>
      </div>
      <div className={s.notes}>
        <UnitsNote />
        <CartaNote />
      </div>
      <AtsCatalog courses={courses} />
      <p className="tiny muted" style={{ marginTop: "var(--space-5)" }}>
        Courses and GSB student counts come from MyGSB&apos;s 2024-25 ATS guide. Ratings and hours come from Carta and
        cover every term Carta holds. Most Law School courses have no Carta ratings.
      </p>
    </>
  );
}
