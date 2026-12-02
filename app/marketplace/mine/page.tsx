// /marketplace/mine: My listings, with Active and Sold tabs (?tab=sold).

import type { Metadata } from 'next';
import Link from 'next/link';
import { Crumbs } from '@/components/marketplace/Crumbs.tsx';
import { CircleCheck, ShoppingBag } from 'lucide-react';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore, type ListingStatus } from '@/lib/marketplace/store.ts';
import { ListingCard } from '@/components/marketplace/ListingCard.tsx';
import styles from '@/components/marketplace/marketplace.module.css';

export const metadata: Metadata = { title: 'My listings' };

export const dynamic = 'force-dynamic';

export default async function MyListingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const tab: ListingStatus = query.tab === 'sold' ? 'sold' : 'active';
  const user = await requireUser(tab === 'sold' ? '/marketplace/mine?tab=sold' : '/marketplace/mine');
  const store = getListingStore();
  const [active, sold] = await Promise.all([store.listBySeller(user.id, 'active'), store.listBySeller(user.id, 'sold')]);
  const listings = tab === 'active' ? active : sold;
  // "You haven't listed anything yet" is only true if the Sold tab is empty too.
  const hasSold = sold.length > 0;

  return (
    <div className="gso-container">
      <Crumbs trail={[{ href: '/marketplace', label: 'Marketplace' }]} current="My listings" />
      <div className={`gso-pagehead ${styles.pageheadTight}`}>
        <div>
          <h1 className="gso-pagehead__title">My listings</h1>
        </div>
        <div className="gso-pagehead__actions">
          <Link href="/marketplace/new" className="gso-btn gso-btn--primary">
            Create listing
          </Link>
        </div>
      </div>

      <div className={styles.stack}>
        {query.done === 'deleted' && (
          <div className="gso-alert gso-alert--success" role="status">
            <CircleCheck aria-hidden="true" />
            <div>
              <p className="gso-alert__title">Listing deleted.</p>
            </div>
          </div>
        )}

        <nav aria-label="My listings">
          <div className="gso-tabs">
            <Link href="/marketplace/mine" aria-current={tab === 'active' ? 'page' : undefined}>
              Active ({active.length})
            </Link>
            <Link href="/marketplace/mine?tab=sold" aria-current={tab === 'sold' ? 'page' : undefined}>
              Sold ({sold.length})
            </Link>
          </div>
        </nav>

        {listings.length === 0 ? (
          <div className="gso-empty">
            <ShoppingBag aria-hidden="true" />
            {tab === 'active' ? (
              <>
                <h2 className="gso-empty__title">{hasSold ? 'No active listings.' : "You haven't listed anything yet."}</h2>
                <p className="gso-empty__body">Moving out or upgrading? Classmates are looking.</p>
                <Link href="/marketplace/new" className="gso-btn gso-btn--primary">
                  Create listing
                </Link>
              </>
            ) : (
              <>
                <h2 className="gso-empty__title">Nothing sold yet.</h2>
                <p className="gso-empty__body">When you mark a listing as sold, it moves here.</p>
              </>
            )}
          </div>
        ) : (
          <div className={styles.grid}>
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
