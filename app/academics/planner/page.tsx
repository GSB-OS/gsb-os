import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getPlannerData } from "@/lib/academics/planner-data";
import Planner from "./Planner";

export const metadata: Metadata = { title: "Course planner" };

export const dynamic = "force-dynamic";

export default async function PlannerPage() {
  const user = await requireUser("/academics/planner");
  const data = await getPlannerData();
  return (
    <>
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">
            <Link href="/academics" className="gso-link">ACADEMICS</Link>
          </p>
          <h1 className="gso-pagehead__title">Course planner</h1>
          <p className="gso-pagehead__lede">
            Lay out your two years quarter by quarter. The planner checks your plan against the MBA graduation rules,
            the unit limits for each quarter and the 2026-27 class times.
          </p>
        </div>
      </div>
      <Planner data={data} userId={user.id} />
    </>
  );
}
