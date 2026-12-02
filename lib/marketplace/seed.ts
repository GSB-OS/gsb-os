// Sample listings for dev and preview databases, so the grid, a listing page
// (including Past prices: the desk was marked down) and the Sold tab have something on them in a demo or a user test
// (docs/modules/marketplace.md, "Seed data"). Run again to replace them.
//
// Made-up content only, sold by the seed users from lib/db/seed-data.ts. Every
// sample is labeled in its data: the title starts with "Sample: " and the
// description says it isn't real. Only listings carrying that label are ever
// replaced, so anything else a seed user (or a real student) posted stays.

import { deflateSync } from 'node:zlib';
import type { ListingCategory } from '../types.ts';
import { seedUserIds, type Db } from './foundation.ts';
import { PostgresListingStore } from './store.ts';
import type { PhotoStore } from './photos.ts';

export const SAMPLE_TITLE_PREFIX = 'Sample: ';
export const SAMPLE_DESCRIPTION_NOTE = 'Sample listing for trying out GSB OS. It isn’t real.';

type SellerKey = keyof Awaited<ReturnType<typeof seedUserIds>>;

type SampleListing = {
  seller: SellerKey;
  title: string;
  description: string;
  category: ListingCategory;
  priceCents: number;
  /** Listed at this price 3 days ago, then marked down to priceCents yesterday, so Past prices has something to show. */
  listedAtCents?: number;
  /** Gets the placeholder photo, when a photo store is given. */
  photo?: boolean;
  sold?: boolean;
};

/** One with a photo, one free, one sold (the plan's "Seed data"). */
export const SAMPLE_LISTINGS: readonly SampleListing[] = [
  {
    seller: 'student', title: 'White desk, 120 cm', category: 'furniture', priceCents: 4000, listedAtCents: 6000, photo: true,
    description: 'Sturdy desk with a cable tray. A few marks on the top. Pick up on campus.',
  },
  {
    seller: 's2', title: 'Microeconomics textbook', category: 'books', priceCents: 0,
    description: 'Some highlighting in the first three chapters. Free to anyone who wants it.',
  },
  {
    seller: 'student', title: 'Desk lamp with USB charger', category: 'electronics', priceCents: 1500, sold: true,
    description: 'Warm light, three brightness levels.',
  },
];

/** The title and description as saved: labeled as a sample in the data itself. */
export function sampleText(s: Pick<SampleListing, 'title' | 'description'>): { title: string; description: string } {
  return { title: `${SAMPLE_TITLE_PREFIX}${s.title}`, description: `${SAMPLE_DESCRIPTION_NOTE} ${s.description}` };
}

/**
 * Replaces the seed users' sample listings with fresh ones. Pass the photo
 * store to give one sample a placeholder photo: Blob only, because the
 * in-memory store lives in the app's process, not this script's.
 */
export async function seedListings(
  db: Db,
  { photos = null, now = new Date() }: { photos?: PhotoStore | null; now?: Date } = {},
): Promise<{ created: number; withPhoto: number }> {
  const ids = await seedUserIds(db);
  const store = new PostgresListingStore(async () => db);

  const old = await db.query<{ id: number }>(
    `select id from listings where seller_id = any($1) and starts_with(title, $2) and description like $3`,
    [Object.values(ids), SAMPLE_TITLE_PREFIX, `${SAMPLE_DESCRIPTION_NOTE}%`],
  );
  for (const { id } of old) {
    const removed = await store.delete(id);
    for (const url of removed?.photoUrls ?? []) await photos?.delete(url);
  }

  let created = 0;
  let withPhoto = 0;
  for (const s of SAMPLE_LISTINGS) {
    const sellerId = ids[s.seller];
    const photoUrls: string[] = [];
    if (s.photo && photos) {
      const put = await photos.put({ contentType: 'image/png', bytes: placeholderPng() }, sellerId, now);
      if (!put.ok) throw new Error(`Sample photo upload failed: ${put.error}`);
      photoUrls.push(put.url);
    }
    const fields = { ...sampleText(s), category: s.category, priceCents: s.priceCents, photoUrls };
    let id: number;
    if (s.listedAtCents === undefined) {
      ({ id } = await store.create({ sellerId, ...fields }, now));
    } else {
      ({ id } = await store.create({ sellerId, ...fields, priceCents: s.listedAtCents }, daysBefore(now, 3)));
      await store.update(id, fields, daysBefore(now, 1));
    }
    if (s.sold) await store.setStatus(id, 'sold', now);
    created++;
    if (photoUrls.length) withPhoto++;
  }
  return { created, withPhoto };
}

const daysBefore = (d: Date, days: number) => new Date(d.getTime() - days * 86_400_000);

/**
 * A plain 1200 × 900 PNG, a soft diagonal gradient: obviously a placeholder,
 * and not anyone's real photo. Built here so the seed needs no image file.
 */
export function placeholderPng(width = 1200, height = 900): Uint8Array<ArrayBuffer> {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    rows[row] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2;
      const i = row + 1 + x * 3;
      rows[i] = Math.round(226 - 40 * t);
      rows[i + 1] = Math.round(232 - 30 * t);
      rows[i + 2] = Math.round(240 - 10 * t);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return new Uint8Array(png);
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function crc32(bytes: Buffer): number {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
