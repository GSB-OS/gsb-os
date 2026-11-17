// A listing id that doesn't exist (or was deleted).

import Link from 'next/link';
import { ShoppingBag } from 'lucide-react';

export default function ListingNotFound() {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Listing not found</h1>
        </div>
      </div>
      <div className="gso-empty">
        <ShoppingBag aria-hidden="true" />
        <h2 className="gso-empty__title">This listing isn&apos;t here anymore</h2>
        <p className="gso-empty__body">The seller may have deleted it. Everything for sale is in the Marketplace.</p>
        <Link href="/marketplace" className="gso-btn gso-btn--primary">
          Go to Marketplace
        </Link>
      </div>
    </div>
  );
}
