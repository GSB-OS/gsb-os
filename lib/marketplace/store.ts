// Where Marketplace keeps listings. Photos are in photos.ts.
//
// TEMPORARY PLACEHOLDER (issue #11). Until the `listings` / `listing_photos`
// migration (planned in docs/modules/marketplace.md) is merged, listings live
// in this process's memory: they start with a few sample listings and are
// emptied on every restart. Pages and actions only use the ListingStore
// interface, so swapping in Postgres later changes this file and nothing else.

import type { Category } from './validation.js';

/** One listing in the public grid. */
export type ListingCardData = {
  id: number;
  title: string;
  category: Category;
  priceCents: number;
  sellerName: string;
  coverUrl: string | null;
  createdAt: Date;
};

export type NewListing = {
  sellerId: number;
  sellerName: string;
  title: string;
  description: string;
  category: Category;
  priceCents: number;
  /** Photo URLs from photos.ts, in order; the first is the cover. */
  photoUrls: string[];
};

export interface ListingStore {
  /** Active listings, newest first, optionally one category. */
  listActive(options: { category: Category | null }): Promise<ListingCardData[]>;
  create(listing: NewListing): Promise<{ id: number }>;
  /** True while listings are only kept in memory. Pages say so. */
  readonly isPlaceholder: boolean;
}

// ---- In-memory placeholder ----

type MemoryListing = NewListing & { id: number; status: 'active' | 'sold'; createdAt: Date };

/** Sample listings shown until the real tables exist. No photos: cards show the empty media box. */
const SAMPLES: Omit<MemoryListing, 'id' | 'createdAt'>[] = [
  { sellerId: 0, sellerName: 'Casey P.', title: 'IKEA desk, white', description: 'Two years old, a few scratches.', category: 'furniture', priceCents: 4000, photoUrls: [], status: 'active' },
  { sellerId: 0, sellerName: 'Riley S.', title: 'Moving boxes, about 20', description: 'Flattened, take as many as you need.', category: 'other', priceCents: 0, photoUrls: [], status: 'active' },
  { sellerId: 0, sellerName: 'Morgan D.', title: 'Microeconomics textbook', description: 'Some highlighting in the first chapters.', category: 'books', priceCents: 2550, photoUrls: [], status: 'active' },
  { sellerId: 0, sellerName: 'Casey P.', title: 'Bike lock', description: 'Sold to a classmate.', category: 'other', priceCents: 1500, photoUrls: [], status: 'sold' },
];

export class MemoryListingStore implements ListingStore {
  readonly isPlaceholder = true;
  #listings: MemoryListing[] = [];
  #nextId = 1;

  constructor({ samples = true, now = new Date() }: { samples?: boolean; now?: Date } = {}) {
    if (!samples) return;
    // Oldest first, an hour apart, so the grid shows the first sample last.
    SAMPLES.forEach((s, i) => {
      this.#listings.push({ ...s, id: this.#nextId++, createdAt: new Date(now.getTime() - (SAMPLES.length - i) * 3_600_000) });
    });
  }

  async listActive({ category }: { category: Category | null }): Promise<ListingCardData[]> {
    return this.#listings
      .filter((l) => l.status === 'active' && (category === null || l.category === category))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id)
      .map((l) => ({
        id: l.id,
        title: l.title,
        category: l.category,
        priceCents: l.priceCents,
        sellerName: l.sellerName,
        coverUrl: l.photoUrls[0] ?? null,
        createdAt: l.createdAt,
      }));
  }

  async create(listing: NewListing): Promise<{ id: number }> {
    const id = this.#nextId++;
    this.#listings.push({ ...listing, photoUrls: [...listing.photoUrls], id, status: 'active', createdAt: new Date() });
    return { id };
  }
}

// One instance per server process, shared by pages, actions and route
// handlers (and kept across hot reloads in development).
const g = globalThis as typeof globalThis & { __gsbMarketplaceListings?: MemoryListingStore };

export function getListingStore(): ListingStore {
  g.__gsbMarketplaceListings ??= new MemoryListingStore();
  return g.__gsbMarketplaceListings;
}
