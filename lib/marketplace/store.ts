// Where Marketplace keeps listings and photos.
//
// TEMPORARY PLACEHOLDER (issue #11). Until the `listings` / `listing_photos`
// migration (proposed in docs/modules/marketplace.md, PR #32) and the Vercel
// Blob store are approved, both stores below live in this process's memory:
// they start with a few sample listings and are emptied on every restart.
// Pages and actions only use the ListingStore and PhotoStore interfaces, so
// swapping in Postgres and Blob later changes this file and nothing else.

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
  /** URLs issued by the PhotoStore, in order; the first is the cover. */
  photoUrls: string[];
};

export interface ListingStore {
  /** Active listings, newest first, optionally one category. */
  listActive(options: { category: Category | null }): Promise<ListingCardData[]>;
  create(listing: NewListing): Promise<{ id: number }>;
  /** True while listings are only kept in memory. Pages say so. */
  readonly isPlaceholder: boolean;
}

export type StoredPhoto = { contentType: string; bytes: Uint8Array<ArrayBuffer> };

export interface PhotoStore {
  /** Saves one photo and returns the URL to show it at. */
  put(photo: StoredPhoto): Promise<string>;
  /** Whether a URL was issued by this store (so forms can't submit any URL). */
  owns(url: string): boolean;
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

export const PHOTO_PATH = '/marketplace/photos/';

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

export class MemoryPhotoStore implements PhotoStore {
  #photos = new Map<string, StoredPhoto>();

  async put(photo: StoredPhoto): Promise<string> {
    const id = crypto.randomUUID();
    this.#photos.set(id, { contentType: photo.contentType, bytes: photo.bytes });
    return PHOTO_PATH + id;
  }

  owns(url: string): boolean {
    return url.startsWith(PHOTO_PATH) && this.#photos.has(url.slice(PHOTO_PATH.length));
  }

  /** Placeholder only: the photo for GET /marketplace/photos/[id]. */
  get(id: string): StoredPhoto | null {
    return this.#photos.get(id) ?? null;
  }
}

// One instance per server process, shared by pages, actions and route
// handlers (and kept across hot reloads in development).
const g = globalThis as typeof globalThis & {
  __gsbMarketplace?: { listings: MemoryListingStore; photos: MemoryPhotoStore };
};

function stores() {
  g.__gsbMarketplace ??= { listings: new MemoryListingStore(), photos: new MemoryPhotoStore() };
  return g.__gsbMarketplace;
}

export function getListingStore(): ListingStore {
  return stores().listings;
}

export function getPhotoStore(): MemoryPhotoStore {
  return stores().photos;
}
