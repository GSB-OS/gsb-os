// Where Marketplace keeps listings: the `listings` and `listing_photos` tables
// (db/migrations/marketplace/001_create_listings.sql). Photos themselves are
// in photos.ts; only their URLs are stored here.
//
// The seller's name and email are read from `users` when needed, never copied
// into Marketplace's tables, so deleting or renaming an account is reflected
// everywhere (security audit SA-04).

import type { ListingCategory, ListingStatus } from '../types.ts';
import { getContactEmails, getDb, getUserNames, type Db } from './foundation.ts';
import { shortName } from './format.js';

export type { ListingStatus } from '../types.ts';

/** One listing in a grid (the public grid or My listings). */
export type ListingCardData = {
  id: number;
  title: string;
  category: ListingCategory;
  priceCents: number;
  status: ListingStatus;
  /** "Bruno T." (writing guide: people in public lists). */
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
  title: string;
  description: string;
  category: ListingCategory;
  priceCents: number;
  /** Photo URLs from photos.ts, in order; the first is the cover. */
  photoUrls: string[];
};

export type ListingChanges = Omit<NewListing, 'sellerId'>;

/** A photo URL is already on another listing (listing_photos.blob_url is unique). */
export class PhotoTakenError extends Error {}

/** The grid shows at most this many listings (no unbounded queries). */
export const GRID_LIMIT = 200;

export interface ListingStore {
  /** Active listings, newest first, optionally one category. At most GRID_LIMIT. */
  listActive(options: { category: ListingCategory | null }): Promise<ListingCardData[]>;
  /** One seller's listings with the given status, newest first. */
  listBySeller(sellerId: number, status: ListingStatus): Promise<ListingCardData[]>;
  get(id: number): Promise<ListingDetail | null>;
  /** Throws PhotoTakenError if a photo is already on another listing. */
  create(listing: NewListing): Promise<{ id: number }>;
  /** The seller's edits. Status, seller and dates stay as they are. False if there's no such listing. */
  update(id: number, changes: ListingChanges): Promise<boolean>;
  /** Sold sets status and sold_at together; relisting clears both. False if there's no such listing. */
  setStatus(id: number, status: ListingStatus, now?: Date): Promise<boolean>;
  /** Deletes the listing and returns its photo URLs so the caller can delete them (photos.ts). Null if there's no such listing. */
  delete(id: number): Promise<{ photoUrls: string[] } | null>;
}

type CardRow = {
  id: number;
  title: string;
  category: ListingCategory;
  price_cents: number;
  status: ListingStatus;
  created_at: Date | string;
  seller_id: number;
  cover_url: string | null;
};

const CARD_SELECT = `
  select l.id, l.title, l.category, l.price_cents, l.status, l.created_at,
         l.seller_id,
         (select p.blob_url from listing_photos p
           where p.listing_id = l.id order by p.position limit 1) as cover_url
    from listings l`;

// Sellers' names and emails are encrypted per student (lib/crypto), so they
// can't be joined in SQL: the foundation decrypts them by id.
async function cards(db: Db, rows: CardRow[]): Promise<ListingCardData[]> {
  const names = await getUserNames(db, rows.map((r) => r.seller_id));
  return rows.map((r) => card(r, names.get(r.seller_id) ?? ''));
}

function card(r: CardRow, sellerName: string): ListingCardData {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    priceCents: r.price_cents,
    status: r.status,
    sellerName: shortName(sellerName),
    coverUrl: r.cover_url,
    createdAt: new Date(r.created_at),
  };
}

export class PostgresListingStore implements ListingStore {
  private readonly db: () => Promise<Db>;

  /** `db` returns the database to use: the app's, or a test's PGlite. */
  constructor(db: () => Promise<Db>) {
    this.db = db;
  }

  async listActive({ category }: { category: ListingCategory | null }): Promise<ListingCardData[]> {
    const db = await this.db();
    const rows = await db.query<CardRow>(
      `${CARD_SELECT}
        where l.status = 'active' and ($1::text is null or l.category = $1::text)
        order by l.created_at desc, l.id desc
        limit ${GRID_LIMIT}`,
      [category],
    );
    return cards(db, rows);
  }

  async listBySeller(sellerId: number, status: ListingStatus): Promise<ListingCardData[]> {
    const db = await this.db();
    const rows = await db.query<CardRow>(
      `${CARD_SELECT}
        where l.seller_id = $1 and l.status = $2
        order by l.created_at desc, l.id desc`,
      [sellerId, status],
    );
    return cards(db, rows);
  }

  async get(id: number): Promise<ListingDetail | null> {
    const db = await this.db();
    const [row] = await db.query<CardRow & { description: string; sold_at: Date | string | null }>(
      `select l.id, l.title, l.category, l.price_cents, l.status, l.created_at,
              l.seller_id, l.description, l.sold_at,
              null as cover_url
         from listings l
        where l.id = $1`,
      [id],
    );
    if (!row) return null;
    const [names, emails] = await Promise.all([getUserNames(db, [row.seller_id]), getContactEmails(db, [row.seller_id])]);
    const photos = await db.query<{ blob_url: string }>(
      'select blob_url from listing_photos where listing_id = $1 order by position',
      [id],
    );
    const photoUrls = photos.map((p) => p.blob_url);
    return {
      ...card({ ...row, cover_url: photoUrls[0] ?? null }, names.get(row.seller_id) ?? ''),
      sellerId: row.seller_id,
      sellerEmail: emails.get(row.seller_id) ?? '',
      description: row.description,
      soldAt: row.sold_at === null ? null : new Date(row.sold_at),
      photoUrls,
    };
  }

  async create(listing: NewListing): Promise<{ id: number }> {
    return photoTaken(() =>
      this.#transaction(async (tx) => {
        const [{ id }] = await tx.query<{ id: number }>(
          `insert into listings (seller_id, title, description, category, price_cents)
           values ($1, $2, $3, $4, $5) returning id`,
          [listing.sellerId, listing.title, listing.description, listing.category, listing.priceCents],
        );
        await insertPhotos(tx, id, listing.photoUrls);
        return { id };
      }),
    );
  }

  async update(id: number, changes: ListingChanges): Promise<boolean> {
    return photoTaken(() =>
      this.#transaction(async (tx) => {
        const updated = await tx.query(
          `update listings
              set title = $2, description = $3, category = $4, price_cents = $5, updated_at = now()
            where id = $1 returning id`,
          [id, changes.title, changes.description, changes.category, changes.priceCents],
        );
        if (updated.length === 0) return false;
        await tx.query('delete from listing_photos where listing_id = $1', [id]);
        await insertPhotos(tx, id, changes.photoUrls);
        return true;
      }),
    );
  }

  async setStatus(id: number, status: ListingStatus, now = new Date()): Promise<boolean> {
    const rows = await (await this.db()).query(
      `update listings
          set status = $2::text,
              sold_at = case when $2::text = 'sold' then $3::timestamptz else null end,
              updated_at = now()
        where id = $1 returning id`,
      [id, status, now],
    );
    return rows.length > 0;
  }

  async delete(id: number): Promise<{ photoUrls: string[] } | null> {
    return this.#transaction(async (tx) => {
      const photos = await tx.query<{ blob_url: string }>(
        'select blob_url from listing_photos where listing_id = $1 order by position',
        [id],
      );
      const deleted = await tx.query('delete from listings where id = $1 returning id', [id]);
      return deleted.length === 0 ? null : { photoUrls: photos.map((p) => p.blob_url) };
    });
  }

  async #transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    return (await this.db()).transaction(fn);
  }
}

async function insertPhotos(tx: Db, listingId: number, urls: readonly string[]): Promise<void> {
  for (const [position, url] of urls.entries()) {
    await tx.query('insert into listing_photos (listing_id, blob_url, position) values ($1, $2, $3)', [listingId, url, position]);
  }
}

/** Turns the database's "photo already on a listing" error into PhotoTakenError. */
async function photoTaken<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const err = e as { code?: string; constraint?: string; message?: string };
    if (err?.code === '23505' && `${err.constraint ?? ''} ${err.message ?? ''}`.includes('blob_url')) {
      throw new PhotoTakenError('A photo is already on another listing.');
    }
    throw e;
  }
}

/** The app's listing store, on the app's database. */
export function getListingStore(): ListingStore {
  return new PostgresListingStore(getDb);
}
