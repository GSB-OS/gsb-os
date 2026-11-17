// /marketplace: the grid of active listings, newest first, with a category
// filter in the URL (?category=books). Signed-in students only.
// Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck, CircleX, Info, ShoppingBag } from 'lucide-react';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore, type ListingCardData } from '@/lib/marketplace/store.ts';
import { PHOTOS_ARE_PLACEHOLDER } from '@/lib/marketplace/photos.ts';
import { CATEGORY_LABELS, parseCategoryParam, type Category } from '@/lib/marketplace/validation.js';
import { ListingCard } from '@/components/marketplace/ListingCard.tsx';
import { CategoryFilter } from '@/components/marketplace/CategoryFilter.tsx';
import styles from '@/components/marketplace/marketplace.module.css';

export const metadata: Metadata = { title: 'Marketplace' };

// Always rendered per request: it depends on who's signed in.
export const dynamic = 'force-dynamic';

type Loaded = { state: 'ok'; listings: ListingCardData[] } | { state: 'error' };

async function load(category: Category | null): Promise<Loaded> {
  try {
    return { state: 'ok', listings: await getListingStore().listActive({ category }) };
  } catch (e) {
    console.error('Loading /marketplace failed:', e);
    return { state: 'error' };
  }
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const category = parseCategoryParam(params.category);
  await requireUser(category ? `/marketplace?category=${category}` : '/marketplace');
  const result = await load(category);

  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Marketplace</h1>
          <p className="gso-pagehead__lede">Furniture, books, tickets and more from classmates. You meet up and pay outside GSB OS.</p>
        </div>
        <div className="gso-pagehead__actions">
          <Link href="/marketplace/mine" className="gso-btn gso-btn--secondary">
            My listings
          </Link>
          <Link href="/marketplace/new" className="gso-btn gso-btn--primary">
            Create listing
          </Link>
        </div>
      </div>

      <div className={styles.stack}>
        {params.done === 'removed' && (
          <div className="gso-alert gso-alert--success" role="status">
            <CircleCheck aria-hidden="true" />
            <div>
              <p className="gso-alert__title">Listing removed.</p>
            </div>
          </div>
        )}

        {result.state === 'ok' && PHOTOS_ARE_PLACEHOLDER && (
          <div className="gso-alert gso-alert--info">
            <Info aria-hidden="true" />
            <div>
              <p className="gso-alert__title">Photos are temporary for now</p>
              <p className="gso-alert__body">
                Listings are saved, but photos are cleared whenever the site restarts until photo storage is set up.
              </p>
            </div>
          </div>
        )}

        {result.state === 'error' && (
          <div className="gso-alert gso-alert--error" role="alert">
            <CircleX aria-hidden="true" />
            <div>
              <p className="gso-alert__title">We couldn&apos;t load listings</p>
              <p className="gso-alert__body">Try again in a minute.</p>
            </div>
          </div>
        )}

        {result.state === 'ok' && (
          <div>
            <CategoryFilter selected={category} />
            {result.listings.length === 0 ? (
              <EmptyGrid category={category} />
            ) : (
              <div className="gso-grid gso-grid--3">
                {result.listings.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyGrid({ category }: { category: Category | null }) {
  if (category) {
    return (
      <div className="gso-empty">
        <ShoppingBag aria-hidden="true" />
        <h2 className="gso-empty__title">No {CATEGORY_LABELS[category].toLowerCase()} listed right now.</h2>
        <p className="gso-empty__body">Check back later, or see everything for sale.</p>
        <Link href="/marketplace" className="gso-btn gso-btn--secondary">
          Show all listings
        </Link>
      </div>
    );
  }
  return (
    <div className="gso-empty">
      <ShoppingBag aria-hidden="true" />
      <h2 className="gso-empty__title">Nothing for sale yet</h2>
      <p className="gso-empty__body">Moving out or upgrading? Create the first listing.</p>
      <Link href="/marketplace/new" className="gso-btn gso-btn--primary">
        Create listing
      </Link>
    </div>
  );
}
