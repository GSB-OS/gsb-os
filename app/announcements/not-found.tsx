// Unknown group or announcement under /announcements.

import Link from 'next/link';

export default function AnnouncementsNotFound() {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">We couldn't find that</h1>
          <p className="gso-pagehead__lede">The group or announcement may have been deleted.</p>
        </div>
      </div>
      <p>
        <Link href="/announcements" className="gso-link">
          Go to announcements
        </Link>
      </p>
    </div>
  );
}
