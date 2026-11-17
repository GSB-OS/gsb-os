// /marketplace: the grid of active listings, newest first, with a category
// filter in the URL (?category=books), GRID_PAGE_SIZE at a time
// (?before=<cursor> for older ones). Signed-in students only.
// Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck, CircleX, Info, ShoppingBag } from 'lucide-react';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore, type GridPage } from '@/lib/marketplace/store.ts';
import { PHOTOS_ARE_PLACEHOLDER } from '@/lib/marketplace/photos.ts';
import { CATEGORY_LABELS, parseCategoryParam, type Category } from '@/lib/marketplace/validation.js';
import { ListingCard } from '@/components/marketplace/ListingCard.tsx';
import { CategoryFilter } from '@/components/marketplace/CategoryFilter.tsx';
import styles from '@/components/marketplace/marketplace.module.css';

export const metadata: Metadata = { title: 'Marketplace' };

// Always rendered per request: it depends on who's signed in.
export const dynamic = 'force-dynamic';

type Loaded = ({ state: 'ok' } & GridPage) | { state: 'error' };

async function load(category: Category | null, before: string | null): Promise<Loaded> {
  try {
    return { state: 'ok', ...(await getListingStore().listActive({ category, before })) };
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
  // A malformed cursor just shows the first page (the store ignores it).
  const before = typeof params.before === 'string' ? params.before : null;
  const result = await load(category, before);
  const gridHref = (cursor: string | null) => {
    const query = new URLSearchParams();
    if (category) query.set('category', category);
    if (cursor) query.set('before', cursor);
    const qs = query.toString();
    return qs ? `/marketplace?${qs}` : '/marketplace';
  };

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
            {result.listings.length === 0 && !before ? (
              <EmptyGrid category={category} />
            ) : (
              <>
                <div className="gso-grid gso-grid--3">
                  {result.listings.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
                {(result.next || before) && (
                  <nav className={styles.pager} aria-label="More listings">
                    {before && (
                      <Link href={gridHref(null)} className="gso-btn gso-btn--secondary">
                        Back to newest
                      </Link>
                    )}
                    {result.next && (
                      <Link href={gridHref(result.next)} className="gso-btn gso-btn--secondary">
                        Show older listings
                      </Link>
                    )}
                  </nav>
                )}
              </>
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
