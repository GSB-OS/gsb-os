// One listing in a grid, in the Card pattern for Marketplace
// (design-system/components/Card.md): photo, title, "category · seller",
// then price and a Sold chip. The whole card links to the listing page.
// With no photo, the media box stays surface-sunken with the category's icon.
// The photo is the cover's small thumbnail (free-plan data transfer).

import Link from 'next/link';
import { CATEGORY_LABELS } from '@/lib/marketplace/validation.js';
import { formatPrice, photoAlt } from '@/lib/marketplace/format.js';
import type { ListingCardData } from '@/lib/marketplace/store.ts';
import { availablePhotos, gridCover } from '@/lib/marketplace/photos.ts';
import { CoverImage } from './CoverImage.tsx';
import { CategoryIcon } from './CategoryIcon.tsx';
import styles from './marketplace.module.css';

export function ListingCard({ listing }: { listing: ListingCardData }) {
  const [cover] = availablePhotos(listing.coverUrl ? [listing.coverUrl] : []);
  return (
    <Link href={`/marketplace/${listing.id}`} className="gso-card">
      <div className="gso-card__media">
        {cover ? (
          <CoverImage {...gridCover(cover)} alt={photoAlt(listing.title, 0, 1)} />
        ) : (
          <CategoryIcon category={listing.category} />
        )}
      </div>
      <h2 className="gso-card__title">
        <span className={styles.clamp}>{listing.title}</span>
      </h2>
      <p className="gso-card__meta">
        {CATEGORY_LABELS[listing.category]} · {listing.sellerName}
      </p>
      <div className="gso-card__footer">
        <span className="gso-price">{formatPrice(listing.priceCents)}</span>
        {listing.status === 'sold' && <span className="gso-chip gso-chip--muted gso-chip--plain">Sold</span>}
      </div>
    </Link>
  );
}
