// A ride id that doesn't exist (or was deleted).

import Link from 'next/link';
import { Car } from 'lucide-react';

export default function RideNotFound() {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Ride not found</h1>
        </div>
      </div>
      <div className="gso-empty">
        <Car aria-hidden="true" />
        <h2 className="gso-empty__title">This ride doesn&apos;t exist</h2>
        <p className="gso-empty__body">It may have been removed. Browse upcoming rides instead.</p>
        <Link href="/rideshare" className="gso-btn gso-btn--secondary">
          See all rides
        </Link>
      </div>
    </div>
  );
}
