import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getProfessors } from "@/lib/academics/static-data";
import ProfessorDirectory from "./ProfessorDirectory";

export const metadata: Metadata = { title: "Professors" };

// Signed-in students only, so each page renders per request.
export const dynamic = "force-dynamic";

export default async function ProfessorsPage() {
  await requireUser("/academics/professors");
  const profs = await getProfessors();
  const teaching = profs.filter((p) => p.quarters_2026_27.length > 0).length;
  const rated = profs.filter((p) => p.eval_terms > 0).length;
  const sponsors = profs.filter((p) => p.sponsor_390.length > 0).length;

  return (
    <>
      <p className="small" style={{ marginTop: "var(--space-5)" }}>
        <Link className="gso-link" href="/academics">Course catalog</Link> / Professors
      </p>
      <div className="gso-pagehead" style={{ paddingTop: "var(--space-3)" }}>
        <div>
          <p className="gso-pagehead__eyebrow">ACADEMICS</p>
          <h1 className="gso-pagehead__title">Professors</h1>
          <p className="gso-pagehead__lede">
            Who teaches what in 2026-27, and how students rated their courses in the official GSB evaluations from Autumn 2024
            to Spring 2026.
          </p>
        </div>
      </div>
      <div className="stats" style={{ marginBottom: "var(--space-5)" }}>
        <div className="stat"><div className="stat__value">{profs.length}</div><div className="stat__label">Professors</div></div>
        <div className="stat"><div className="stat__value">{teaching}</div><div className="stat__label">Teaching in 2026-27</div></div>
        <div className="stat"><div className="stat__value">{rated}</div><div className="stat__label">With official evaluations</div></div>
        <div className="stat"><div className="stat__value">{sponsors}</div><div className="stat__label">Sponsor GSBGEN 390</div></div>
      </div>
      <ProfessorDirectory profs={profs} />
    </>
  );
}
