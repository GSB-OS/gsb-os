import Link from 'next/link';
import { Megaphone } from 'lucide-react';

export default function AnnouncementNotFound() {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Announcements</h1>
        </div>
      </div>
      <div className="gso-empty">
        <Megaphone aria-hidden="true" />
        <h2 className="gso-empty__title">We couldn&apos;t find that announcement</h2>
        <p className="gso-empty__body">It may have been deleted, or the link may be wrong.</p>
        <Link href="/announcements" className="gso-btn gso-btn--secondary">
          Back to announcements
        </Link>
      </div>
    </div>
  );
}
