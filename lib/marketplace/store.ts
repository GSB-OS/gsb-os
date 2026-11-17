// Where Marketplace keeps listings. Photos are in photos.ts.
//
// TEMPORARY PLACEHOLDER (issue #11). Until the `listings` / `listing_photos`
// migration (planned in docs/modules/marketplace.md) is merged, listings live
// in this process's memory: they start with a few sample listings and are
// emptied on every restart. Pages and actions only use the ListingStore
// interface, so swapping in Postgres later changes this file and nothing else.

import type { Category } from './validation.js';

export type ListingStatus = 'active' | 'sold';

/** One listing in a grid (the public grid or My listings). */
export type ListingCardData = {
  id: number;
  title: string;
  category: Category;
  priceCents: number;
  status: ListingStatus;
  sellerName: string;
  coverUrl: string | null;
  createdAt: Date;
};

/** Everything the listing page shows. The seller's email is only for signed-in students. */
export type ListingDetail = ListingCardData & {
  sellerId: number;
  sellerEmail: string;
  description: string;
  soldAt: Date | null;
  photoUrls: string[];
};

export type NewListing = {
  sellerId: number;
  sellerName: string;
  sellerEmail: string;
  title: string;
  description: string;
  category: Category;
  priceCents: number;
  /** Photo URLs from photos.ts, in order; the first is the cover. */
  photoUrls: string[];
};

export type ListingChanges = Pick<NewListing, 'title' | 'description' | 'category' | 'priceCents' | 'photoUrls'>;

export interface ListingStore {
  /** Active listings, newest first, optionally one category. */
  listActive(options: { category: Category | null }): Promise<ListingCardData[]>;
  /** One seller's listings with the given status, newest first. */
  listBySeller(sellerId: number, status: ListingStatus): Promise<ListingCardData[]>;
  get(id: number): Promise<ListingDetail | null>;
  create(listing: NewListing): Promise<{ id: number }>;
  /** The seller's edits. Status, seller and dates stay as they are. False if there's no such listing. */
  update(id: number, changes: ListingChanges): Promise<boolean>;
  /** Sold sets status and sold_at together; relisting clears both. False if there's no such listing. */
  setStatus(id: number, status: ListingStatus, now?: Date): Promise<boolean>;
  /** Deletes the listing and returns its photo URLs so the caller can delete them (photos.ts). Null if there's no such listing. */
  delete(id: number): Promise<{ photoUrls: string[] } | null>;
  /** True while listings are only kept in memory. Pages say so. */
  readonly isPlaceholder: boolean;
}

// ---- In-memory placeholder ----

type MemoryListing = NewListing & { id: number; status: ListingStatus; soldAt: Date | null; createdAt: Date };

/**
 * Sample listings shown until the real tables exist, from the seed users in
 * lib/db/seed-data.ts. sellerId 0 matches no one, so nobody but an admin can
 * change them. No photos: cards show the category icon.
 */
const SAMPLES: Omit<MemoryListing, 'id' | 'createdAt' | 'soldAt'>[] = [
  { sellerId: 0, sellerName: 'Casey P.', sellerEmail: 'test.student2@stanford.edu', title: 'IKEA desk, white', description: 'Two years old, a few scratches.\nPick up near campus.', category: 'furniture', priceCents: 4000, photoUrls: [], status: 'active' },
  { sellerId: 0, sellerName: 'Riley S.', sellerEmail: 'test.student3@stanford.edu', title: 'Moving boxes, about 20', description: 'Flattened, take as many as you need.', category: 'other', priceCents: 0, photoUrls: [], status: 'active' },
  { sellerId: 0, sellerName: 'Morgan D.', sellerEmail: 'test.student4@stanford.edu', title: 'Microeconomics textbook', description: 'Some highlighting in the first chapters.', category: 'books', priceCents: 2550, photoUrls: [], status: 'active' },
  { sellerId: 0, sellerName: 'Casey P.', sellerEmail: 'test.student2@stanford.edu', title: 'Bike lock', description: 'Sold to a classmate.', category: 'other', priceCents: 1500, photoUrls: [], status: 'sold' },
];

export class MemoryListingStore implements ListingStore {
  readonly isPlaceholder = true;
  #listings: MemoryListing[] = [];
  #nextId = 1;

  constructor({ samples = true, now = new Date() }: { samples?: boolean; now?: Date } = {}) {
    if (!samples) return;
    // Oldest first, an hour apart, so the grid shows the first sample last.
    SAMPLES.forEach((s, i) => {
      const createdAt = new Date(now.getTime() - (SAMPLES.length - i) * 3_600_000);
      this.#listings.push({ ...s, id: this.#nextId++, createdAt, soldAt: s.status === 'sold' ? createdAt : null });
    });
  }

  async listActive({ category }: { category: Category | null }): Promise<ListingCardData[]> {
    return this.#cards((l) => l.status === 'active' && (category === null || l.category === category));
  }

  async listBySeller(sellerId: number, status: ListingStatus): Promise<ListingCardData[]> {
    return this.#cards((l) => l.sellerId === sellerId && l.status === status);
  }

  async get(id: number): Promise<ListingDetail | null> {
    const l = this.#find(id);
    if (!l) return null;
    return {
      ...card(l),
      sellerId: l.sellerId,
      sellerEmail: l.sellerEmail,
      description: l.description,
      soldAt: l.soldAt,
      photoUrls: [...l.photoUrls],
    };
  }

  async create(listing: NewListing): Promise<{ id: number }> {
    const id = this.#nextId++;
    this.#listings.push({ ...listing, photoUrls: [...listing.photoUrls], id, status: 'active', soldAt: null, createdAt: new Date() });
    return { id };
  }

  async update(id: number, changes: ListingChanges): Promise<boolean> {
    const l = this.#find(id);
    if (!l) return false;
    Object.assign(l, {
      title: changes.title,
      description: changes.description,
      category: changes.category,
      priceCents: changes.priceCents,
      photoUrls: [...changes.photoUrls],
    });
    return true;
  }

  async setStatus(id: number, status: ListingStatus, now = new Date()): Promise<boolean> {
    const l = this.#find(id);
    if (!l) return false;
    l.status = status;
    l.soldAt = status === 'sold' ? now : null;
    return true;
  }

  async delete(id: number): Promise<{ photoUrls: string[] } | null> {
    const i = this.#listings.findIndex((l) => l.id === id);
    if (i === -1) return null;
    const [removed] = this.#listings.splice(i, 1);
    return { photoUrls: removed.photoUrls };
  }

  #find(id: number) {
    return this.#listings.find((l) => l.id === id);
  }

  #cards(keep: (l: MemoryListing) => boolean): ListingCardData[] {
    return this.#listings
      .filter(keep)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id)
      .map(card);
  }
}

function card(l: MemoryListing): ListingCardData {
  return {
    id: l.id,
    title: l.title,
    category: l.category,
    priceCents: l.priceCents,
    status: l.status,
    sellerName: l.sellerName,
    coverUrl: l.photoUrls[0] ?? null,
    createdAt: l.createdAt,
  };
}

// One instance per server process (kept across hot reloads in development).
const g = globalThis as typeof globalThis & { __gsbMarketplaceListings?: MemoryListingStore };

export function getListingStore(): ListingStore {
  g.__gsbMarketplaceListings ??= new MemoryListingStore();
  return g.__gsbMarketplaceListings;
}
