// One listing in a grid, in the Card pattern for Marketplace
// (design-system/components/Card.md): photo, title, "category · seller",
// then price, when it was posted and a Sold chip. The whole card links to the
// listing page. Over the photo: "Sample" for made-up sample listings, "New"
// for listings from the last 7 days, and the photo count when there's more
// than one. With no photo, the media box stays surface-sunken with the
// category's icon.
// The photo is the cover's small thumbnail (free-plan data transfer).

import Link from 'next/link';
import { Images } from 'lucide-react';
import { CATEGORY_LABELS } from '@/lib/marketplace/validation.js';
import { formatPosted, formatPrice, photoAlt } from '@/lib/marketplace/format.js';
import type { ListingCardData } from '@/lib/marketplace/store.ts';
import { availablePhotos, gridCover } from '@/lib/marketplace/photos.ts';
import { CoverImage } from './CoverImage.tsx';
import { CategoryIcon } from './CategoryIcon.tsx';
import styles from './marketplace.module.css';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function ListingCard({ listing, now = new Date() }: { listing: ListingCardData; now?: Date }) {
  const [cover] = availablePhotos(listing.coverUrl ? [listing.coverUrl] : []);
  const sold = listing.status === 'sold';
  const isNew = !sold && now.getTime() - listing.createdAt.getTime() < WEEK_MS;
  const free = listing.priceCents === 0;
  return (
    <Link href={`/marketplace/${listing.id}`} className="gso-card">
      <div className="gso-card__media">
        {cover ? (
          <CoverImage {...gridCover(cover)} alt={photoAlt(listing.title, 0, 1)} />
        ) : (
          <CategoryIcon category={listing.category} />
        )}
      </div>
      {(listing.sample || isNew || (cover && listing.photoCount > 1)) && (
        <div className={styles.mediaBadges}>
          {listing.sample && <span className="gso-chip gso-chip--plain gso-chip--muted">Sample</span>}
          {isNew && <span className="gso-chip gso-chip--plain gso-chip--info">New</span>}
          {cover && listing.photoCount > 1 && (
            <span className={styles.photoCount}>
              <Images aria-hidden="true" />
              {listing.photoCount}
              <span className={styles.visuallyHidden}> photos</span>
            </span>
          )}
        </div>
      )}
      <h2 className="gso-card__title">
        <span className={styles.clamp}>{listing.title}</span>
      </h2>
      <p className="gso-card__meta">
        {CATEGORY_LABELS[listing.category]} · {listing.sellerName}
      </p>
      <div className="gso-card__footer">
        {free ? (
          <span className="gso-chip gso-chip--plain gso-chip--success">Free</span>
        ) : (
          <span className="gso-price">{formatPrice(listing.priceCents)}</span>
        )}
        {sold && <span className="gso-chip gso-chip--muted gso-chip--plain">Sold</span>}
        <span className={`${styles.posted} body-sm`}>{formatPosted(listing.createdAt, now)}</span>
      </div>
    </Link>
  );
}
