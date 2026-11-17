// One listing in the /marketplace grid, in the Card pattern for Marketplace
// (design-system/components/Card.md): photo, title, "category · seller",
// then price. A <div>, not a link, until the listing page exists (phase 3).
// With no photo, the media box stays surface-sunken with the category's icon.

import { BookOpen, House, Laptop, Package, Shirt, Sofa, Ticket, type LucideIcon } from 'lucide-react';
import { CATEGORY_LABELS, type Category } from '@/lib/marketplace/validation.js';
import { formatPrice, photoAlt } from '@/lib/marketplace/format.js';
import type { ListingCardData } from '@/lib/marketplace/store.ts';
import styles from './marketplace.module.css';

const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  furniture: Sofa,
  electronics: Laptop,
  books: BookOpen,
  clothing: Shirt,
  tickets: Ticket,
  housing: House,
  other: Package,
};

export function ListingCard({ listing }: { listing: ListingCardData }) {
  const Icon = CATEGORY_ICONS[listing.category];
  return (
    <article className="gso-card">
      <div className="gso-card__media">
        {listing.coverUrl ? (
          <img src={listing.coverUrl} alt={photoAlt(listing.title, 0, 1)} loading="lazy" />
        ) : (
          <div className={styles.noPhoto}>
            <Icon aria-hidden="true" />
          </div>
        )}
      </div>
      <h2 className="gso-card__title">{listing.title}</h2>
      <p className="gso-card__meta">
        {CATEGORY_LABELS[listing.category]} · {listing.sellerName}
      </p>
      <div className="gso-card__footer">
        <span className="gso-price">{formatPrice(listing.priceCents)}</span>
      </div>
    </article>
  );
}
