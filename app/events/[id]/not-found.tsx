import Link from 'next/link';
import { CalendarX } from 'lucide-react';

export default function EventNotFound() {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Events</h1>
        </div>
      </div>
      <div className="gso-empty">
        <CalendarX aria-hidden="true" />
        <h2 className="gso-empty__title">We couldn&apos;t find that event</h2>
        <p className="gso-empty__body">It may have been removed, or the link may be wrong.</p>
        <Link href="/events" className="gso-btn gso-btn--secondary">
          Browse events
        </Link>
      </div>
    </div>
  );
}
