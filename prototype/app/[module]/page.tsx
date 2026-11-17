import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

const MODULES: Record<string, { name: string; owner: string }> = {
  announcements: { name: "Announcements", owner: "Yerbatyr" },
  events: { name: "Events", owner: "Alejandro" },
  marketplace: { name: "Marketplace", owner: "Arjun" },
  rideshare: { name: "Rideshare", owner: "Wakaba" },
};

export function generateStaticParams() {
  return Object.keys(MODULES).map((module) => ({ module }));
}

export default function ModulePlaceholder({ params }: PageProps<"/[module]">) {
  return (
    <Suspense fallback={null}>
      <Placeholder params={params} />
    </Suspense>
  );
}

async function Placeholder({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const m = MODULES[module];
  if (!m) notFound();
  return (
    <>
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">{m.name.toUpperCase()} <span className="badge-placeholder" style={{ marginLeft: 8 }}>Placeholder</span></p>
          <h1 className="gso-pagehead__title">{m.name}</h1>
        </div>
      </div>
      <div className="gso-empty">
        <p className="gso-empty__title">Coming soon</p>
        <p className="gso-empty__body">{m.owner} is building this module. This page only exists so the navigation can be demonstrated.</p>
        <Link className="gso-btn gso-btn--secondary" href="/academics">See Academics</Link>
      </div>
    </>
  );
}
