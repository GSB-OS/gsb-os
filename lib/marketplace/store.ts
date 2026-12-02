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
import { listingLimitProblem, LISTING_LIMITS, PHOTO_RETENTION } from './limits.js';
import { CATEGORIES, likePattern } from './validation.js';
import { IS_SAMPLE_SQL, isSampleDescription } from './samples.ts';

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
  /** How many photos the listing has (the card shows a count when it's more than one). */
  photoCount: number;
  createdAt: Date;
  /** A made-up sample listing (lib/marketplace/samples.ts): labeled, with no seller to contact. */
  sample: boolean;
};

/** Everything the listing page shows. The seller's email is only for signed-in students. */
export type ListingDetail = ListingCardData & {
  sellerId: number;
  sellerEmail: string;
  description: string;
  soldAt: Date | null;
  photoUrls: string[];
  /** Every price this listing has had, oldest first; the last is the current price. */
  priceHistory: PricePoint[];
};

/** One price a listing had, and when it was set (null: before price history was kept). */
export type PricePoint = { priceCents: number; at: Date | null };

/** The most past prices kept per listing; older ones are dropped. */
export const PRICE_HISTORY_MAX = 20;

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

/** A seller is over a listing limit (lib/marketplace/limits.js). The message is for the seller. */
export class ListingLimitError extends Error {}

/** Listings per page of the grid (no unbounded queries, security audit SA-32). */
export const GRID_PAGE_SIZE = 24;

/** One page of the grid, how many listings match in all (every page), and the cursor for the next page (null on the last page). */
export type GridPage = { listings: ListingCardData[]; total: number; next: string | null };

/** The grid's summary tiles: active listings, those from the last 7 days, free ones, and distinct sellers. */
export type GridStats = { active: number; newThisWeek: number; free: number; sellers: number };

/** The grid's sort orders (validation.js SORTS). */
export type GridSort = 'newest' | 'price-low' | 'price-high';

export interface ListingStore {
  /**
   * One page of active listings, newest first or by price, optionally one
   * category. The grid pages by `offset` (numbered pages); `before` is the
   * `next` cursor from the previous page, for the same sort.
   */
  listActive(options: {
    category: ListingCategory | null;
    /** Matches the title or description, as plain text (parseSearchParam first). */
    query?: string | null;
    sort?: GridSort;
    before?: string | null;
    limit?: number;
    offset?: number;
  }): Promise<GridPage>;
  /** How many active listings each category has, matching the search if there is one. */
  categoryCounts(query?: string | null): Promise<Record<ListingCategory, number>>;
  /** Counts for the grid's summary tiles, over active listings. */
  stats(now?: Date): Promise<GridStats>;
  /** One seller's listings with the given status, newest first. */
  listBySeller(sellerId: number, status: ListingStatus): Promise<ListingCardData[]>;
  get(id: number): Promise<ListingDetail | null>;
  /**
   * Throws PhotoTakenError if a photo is already on another listing, and
   * ListingLimitError if the seller has too many active listings or created
   * too many today.
   */
  create(listing: NewListing, now?: Date): Promise<{ id: number }>;
  /** The seller's edits. Status, seller and dates stay as they are. False if there's no such listing. */
  update(id: number, changes: ListingChanges, now?: Date): Promise<boolean>;
  /**
   * Sold sets status and sold_at together; relisting clears both. False if
   * there's no such listing. Relisting throws ListingLimitError if the seller
   * already has the most active listings allowed.
   */
  setStatus(id: number, status: ListingStatus, now?: Date): Promise<boolean>;
  /**
   * Removes the photos of listings sold more than PHOTO_RETENTION.soldDays
   * ago (at most `limit` photos) and returns their URLs so the caller can
   * delete the files (photos.ts). The listings stay, without photos.
   */
  removeOldSoldPhotos(now?: Date, limit?: number): Promise<string[]>;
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
  photo_count?: number;
  is_sample?: boolean;
};

const CARD_SELECT = `
  select l.id, l.title, l.category, l.price_cents, l.status, l.created_at,
         l.seller_id,
         (select p.blob_url from listing_photos p
           where p.listing_id = l.id order by p.position limit 1) as cover_url,
         (select count(*)::int from listing_photos p where p.listing_id = l.id) as photo_count,
         ${IS_SAMPLE_SQL} as is_sample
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
    photoCount: r.photo_count ?? (r.cover_url ? 1 : 0),
    createdAt: new Date(r.created_at),
    sample: r.is_sample ?? false,
  };
}

export class PostgresListingStore implements ListingStore {
  private readonly db: () => Promise<Db>;

  /** `db` returns the database to use: the app's, or a test's PGlite. */
  constructor(db: () => Promise<Db>) {
    this.db = db;
  }

  async listActive({
    category,
    query = null,
    sort = 'newest',
    before = null,
    limit = GRID_PAGE_SIZE,
    offset = 0,
  }: {
    category: ListingCategory | null;
    query?: string | null;
    sort?: GridSort;
    before?: string | null;
    limit?: number;
    /** Listings to skip, for numbered pages (page 3 skips 2 × limit). */
    offset?: number;
  }): Promise<GridPage> {
    const db = await this.db();
    const pattern = query ? likePattern(query) : null;
    let rows: (CardRow & { cursor_key: string })[];
    if (sort === 'newest') {
      const cursor = parseCursor(before);
      // Keyset paging on (created_at, id): stable while listings are added,
      // and the cursor keeps Postgres's microseconds so no row is skipped.
      rows = await db.query<CardRow & { cursor_key: string }>(
        `select * from (${CARD_SELECT}
          where l.status = 'active' and ($1::text is null or l.category = $1::text)
            and ($5::text is null or l.title ilike $5::text escape '\\' or l.description ilike $5::text escape '\\')
            and ($2::timestamptz is null or (l.created_at, l.id) < ($2::timestamptz, $3::integer))
          order by l.created_at desc, l.id desc
          limit $4 offset $6) page,
          lateral (select to_char(page.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_key) c`,
        [category, cursor?.at ?? null, cursor?.id ?? null, limit + 1, pattern, offset],
      );
    } else {
      // Keyset paging on (price_cents, id), cheapest or dearest first.
      const cursor = parsePriceCursor(before);
      const [cmp, dir] = sort === 'price-low' ? ['>', 'asc'] : ['<', 'desc'];
      rows = await db.query<CardRow & { cursor_key: string }>(
        `select page.*, 'p' || page.price_cents as cursor_key from (${CARD_SELECT}
          where l.status = 'active' and ($1::text is null or l.category = $1::text)
            and ($5::text is null or l.title ilike $5::text escape '\\' or l.description ilike $5::text escape '\\')
            and ($2::integer is null or (l.price_cents, l.id) ${cmp} ($2::integer, $3::integer))
          order by l.price_cents ${dir}, l.id ${dir}
          limit $4 offset $6) page`,
        [category, cursor?.price ?? null, cursor?.id ?? null, limit + 1, pattern, offset],
      );
    }
    const [{ total }] = await db.query<{ total: number }>(
      `select count(*)::int as total from listings l
        where l.status = 'active' and ($1::text is null or l.category = $1::text)
          and ($2::text is null or l.title ilike $2::text escape '\\' or l.description ilike $2::text escape '\\')`,
      [category, query ? likePattern(query) : null],
    );
    const more = rows.length > limit;
    const shown = more ? rows.slice(0, limit) : rows;
    const last = shown[shown.length - 1];
    return { listings: await cards(db, shown), total, next: more && last ? `${last.cursor_key}_${last.id}` : null };
  }

  async categoryCounts(query: string | null = null): Promise<Record<ListingCategory, number>> {
    const rows = await (await this.db()).query<{ category: ListingCategory; n: number }>(
      `select category, count(*)::int as n from listings l
        where l.status = 'active'
          and ($1::text is null or l.title ilike $1::text escape '\\' or l.description ilike $1::text escape '\\')
        group by category`,
      [query ? likePattern(query) : null],
    );
    const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<ListingCategory, number>;
    for (const r of rows) counts[r.category] = r.n;
    return counts;
  }

  async stats(now: Date = new Date()): Promise<GridStats> {
    const db = await this.db();
    const [row] = await db.query<{ active: number; new_this_week: number; free: number; sellers: number }>(
      `select count(*)::int as active,
              count(*) filter (where created_at > $1::timestamptz - interval '7 days')::int as new_this_week,
              count(*) filter (where price_cents = 0)::int as free,
              count(distinct seller_id)::int as sellers
         from listings where status = 'active'`,
      [now.toISOString()],
    );
    return { active: row.active, newThisWeek: row.new_this_week, free: row.free, sellers: row.sellers };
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
    const prices = await db.query<{ price_cents: number; changed_at: Date | string | null }>(
      'select price_cents, changed_at from listing_price_changes where listing_id = $1 order by id',
      [id],
    );
    const priceHistory = prices.map((p) => ({ priceCents: p.price_cents, at: p.changed_at === null ? null : new Date(p.changed_at) }));
    if (priceHistory.at(-1)?.priceCents !== row.price_cents) priceHistory.push({ priceCents: row.price_cents, at: null });
    return {
      ...card(
        { ...row, cover_url: photoUrls[0] ?? null, photo_count: photoUrls.length, is_sample: isSampleDescription(row.description) },
        names.get(row.seller_id) ?? '',
      ),
      sellerId: row.seller_id,
      sellerEmail: emails.get(row.seller_id) ?? '',
      description: row.description,
      soldAt: row.sold_at === null ? null : new Date(row.sold_at),
      photoUrls,
      priceHistory,
    };
  }

  async create(listing: NewListing, now = new Date()): Promise<{ id: number }> {
    return photoTaken(() =>
      this.#transaction(async (tx) => {
        await lockSeller(tx, listing.sellerId);
        const problem = listingLimitProblem(await sellerCounts(tx, listing.sellerId, now), now);
        if (problem) throw new ListingLimitError(problem);
        const [{ id }] = await tx.query<{ id: number }>(
          `insert into listings (seller_id, title, description, category, price_cents, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $6) returning id`,
          [listing.sellerId, listing.title, listing.description, listing.category, listing.priceCents, now],
        );
        await insertPhotos(tx, id, listing.photoUrls);
        await tx.query('insert into listing_price_changes (listing_id, price_cents, changed_at) values ($1, $2, $3)', [
          id,
          listing.priceCents,
          now,
        ]);
        return { id };
      }),
    );
  }

  async update(id: number, changes: ListingChanges, now = new Date()): Promise<boolean> {
    return photoTaken(() =>
      this.#transaction(async (tx) => {
        // The price before this edit, locked so two edits can't both record a change.
        const [before] = await tx.query<{ price_cents: number }>('select price_cents from listings where id = $1 for update', [id]);
        if (!before) return false;
        await tx.query(
          `update listings
              set title = $2, description = $3, category = $4, price_cents = $5, updated_at = $6
            where id = $1`,
          [id, changes.title, changes.description, changes.category, changes.priceCents, now],
        );
        if (before.price_cents !== changes.priceCents) await recordPriceChange(tx, id, before.price_cents, changes.priceCents, now);
        await tx.query('delete from listing_photos where listing_id = $1', [id]);
        await insertPhotos(tx, id, changes.photoUrls);
        return true;
      }),
    );
  }

  async setStatus(id: number, status: ListingStatus, now = new Date()): Promise<boolean> {
    return this.#transaction(async (tx) => {
      if (status === 'active') {
        const [row] = await tx.query<{ seller_id: number; status: ListingStatus }>(
          'select seller_id, status from listings where id = $1',
          [id],
        );
        if (!row) return false;
        if (row.status !== 'active') {
          await lockSeller(tx, row.seller_id);
          const { active } = await sellerCounts(tx, row.seller_id, now);
          if (active >= LISTING_LIMITS.activeMax) {
            throw new ListingLimitError(
              `You have ${LISTING_LIMITS.activeMax} listings for sale, the most we allow. Mark one as sold or delete it to relist this one.`,
            );
          }
        }
      }
      const rows = await tx.query(
        `update listings
            set status = $2::text,
                sold_at = case when $2::text = 'sold' then $3::timestamptz else null end,
                updated_at = now()
          where id = $1 returning id`,
        [id, status, now],
      );
      return rows.length > 0;
    });
  }

  async removeOldSoldPhotos(now = new Date(), limit = 500): Promise<string[]> {
    const rows = await (await this.db()).query<{ blob_url: string }>(
      `delete from listing_photos
        where id in (
          select p.id from listing_photos p join listings l on l.id = p.listing_id
           where l.status = 'sold'
             and l.sold_at < $1::timestamptz - make_interval(days => $2::int)
           limit $3)
        returning blob_url`,
      [now, PHOTO_RETENTION.soldDays, limit],
    );
    return rows.map((r) => r.blob_url);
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

/** Serializes a seller's create and relist until the transaction ends, so two submits can't both take the last slot. */
async function lockSeller(tx: Db, sellerId: number): Promise<void> {
  await tx.query("select pg_advisory_xact_lock(hashtext('marketplace:listings'), $1)", [sellerId]);
}

/** A seller's active listings now, and the times of listings they created in the last day (deleted ones aren't counted). */
async function sellerCounts(tx: Db, sellerId: number, now: Date): Promise<{ active: number; createdTimes: Date[] }> {
  const [counts] = await tx.query<{ active: number | string }>(
    "select count(*) filter (where status = 'active') as active from listings where seller_id = $1",
    [sellerId],
  );
  const recent = await tx.query<{ created_at: Date | string }>(
    `select created_at from listings where seller_id = $1 and created_at > $2::timestamptz - interval '1 day' order by created_at`,
    [sellerId, now],
  );
  return { active: Number(counts.active), createdTimes: recent.map((r) => new Date(r.created_at)) };
}

/** Reads a price-sorted grid cursor ("p<cents>_<id>"); anything malformed means the first page. */
function parsePriceCursor(before: string | null): { price: number; id: number } | null {
  const match = before ? /^p(\d{1,8})_(\d{1,9})$/.exec(before) : null;
  return match ? { price: Number(match[1]), id: Number(match[2]) } : null;
}

/** Reads a grid cursor ("<ISO time>_<id>"); anything malformed means the first page. */
function parseCursor(before: string | null): { at: string; id: number } | null {
  const match = before ? /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)_(\d{1,9})$/.exec(before) : null;
  if (!match || Number.isNaN(Date.parse(match[1]))) return null;
  return { at: match[1], id: Number(match[2]) };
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

/**
 * Records a new price. A listing from before price history was kept has no
 * rows yet, so its old price goes in first, undated.
 */
async function recordPriceChange(tx: Db, listingId: number, oldCents: number, newCents: number, now: Date): Promise<void> {
  const [{ n }] = await tx.query<{ n: number }>(
    'select count(*)::int as n from listing_price_changes where listing_id = $1',
    [listingId],
  );
  if (n === 0) {
    await tx.query('insert into listing_price_changes (listing_id, price_cents, changed_at) values ($1, $2, null)', [listingId, oldCents]);
  }
  await tx.query('insert into listing_price_changes (listing_id, price_cents, changed_at) values ($1, $2, $3)', [listingId, newCents, now]);
  // Keep the newest PRICE_HISTORY_MAX, so a seller editing often can't grow the table without limit.
  await tx.query(
    `delete from listing_price_changes
      where listing_id = $1
        and id not in (select id from listing_price_changes where listing_id = $1 order by id desc limit $2)`,
    [listingId, PRICE_HISTORY_MAX],
  );
}

/** The app's listing store, on the app's database. */
export function getListingStore(): ListingStore {
  return new PostgresListingStore(getDb);
}
