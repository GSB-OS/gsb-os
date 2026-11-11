import Link from "next/link";

export default function NotFound() {
  return (
    <div className="gso-empty" style={{ marginTop: "var(--space-7)" }}>
      <p className="gso-empty__title">We couldn&apos;t find that page</p>
      <p className="gso-empty__body">The course code may be wrong, or the course isn&apos;t in the catalog.</p>
      <Link className="gso-btn gso-btn--secondary" href="/academics">Back to the course catalog</Link>
    </div>
  );
}
