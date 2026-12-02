// Sample listings, so the Marketplace looks like a real one in a demo, a user
// test or on the live site: about 50 listings across every category, spread
// over the last three weeks. On dev and preview databases they come from the
// seed users in lib/db/seed-data.ts (npm run marketplace:seed); on Vercel
// builds, from the sample sellers (sample-sellers.ts,
// scripts/marketplace-samples.ts). Some were marked down (Past prices), some
// are free and some already sold. (docs/modules/marketplace.md, "Seed data".)
// Run again to replace them.
//
// Made-up content only: no real people, phone numbers or addresses, just
// general places like "EV" or "GSB campus". Every sample is labeled in its
// data: its description ends with a note saying it isn't real (samples.ts),
// and the app shows a Sample chip and no Contact seller for it. Only listings
// by the given sellers carrying that note are ever replaced, so anything else
// a seed user (or a real student) posted stays.
import type { ListingCategory } from '../types.ts';
import { seedUserIds, type Db } from './foundation.ts';
import type { PhotoStore } from './photos.ts';
import { isSamplePhotoUrl, SAMPLE_DESCRIPTION_NOTE, samplePhotoUrl } from './samples.ts';

export { SAMPLE_DESCRIPTION_NOTE };

export type SellerKey = keyof Awaited<ReturnType<typeof seedUserIds>>;

type SampleListing = {
  seller: SellerKey;
  title: string;
  description: string;
  category: ListingCategory;
  priceCents: number;
  /** Posted this many days before the seed runs (0 = today). */
  daysAgo: number;
  /** First listed at this price, then marked down to priceCents a day later, so Past prices has something to show. */
  listedAtCents?: number;
  sold?: boolean;
};

const $ = (dollars: number) => Math.round(dollars * 100);

/** About 50 listings. Each seller keeps under the 12-for-sale limit. */
export const SAMPLE_LISTINGS: readonly SampleListing[] = [
  // Furniture
  { seller: 'student', category: 'furniture', title: 'White desk, 120 cm', priceCents: $(40), listedAtCents: $(60), daysAgo: 3,
    description: 'Sturdy desk with a cable tray. A few marks on the top. Pick up on campus.' },
  { seller: 's2', category: 'furniture', title: 'Herman Miller Aeron chair, size B', priceCents: $(350), listedAtCents: $(425), daysAgo: 9,
    description: 'Fully adjustable, lumbar pad included. Bought refurbished last year. Saved my back through first-year core.' },
  { seller: 's3', category: 'furniture', title: 'IKEA Kallax shelf, 4x4, white', priceCents: $(45), daysAgo: 1,
    description: 'Great for books and bins. Already taken apart, all hardware in a bag. Pick up in EV.' },
  { seller: 's4', category: 'furniture', title: 'Queen mattress and frame', priceCents: $(150), daysAgo: 6,
    description: 'Casper mattress, about 2 years old, always with a protector. Metal frame, no box spring needed. Need it gone before winter break.' },
  { seller: 's5', category: 'furniture', title: 'Gray 3-seat sofa', priceCents: $(220), listedAtCents: $(300), daysAgo: 12,
    description: 'Comfortable, no stains, pet-free home. You’ll need a friend and a van; it fits through a standard door.' },
  { seller: 'leader', category: 'furniture', title: 'Round dining table with 2 chairs', priceCents: $(80), daysAgo: 4,
    description: 'Solid wood top, seats four at a squeeze. Perfect for a Schwab or EV apartment.' },
  { seller: 'student', category: 'furniture', title: 'Standing desk converter', priceCents: $(60), daysAgo: 15, sold: true,
    description: 'Sits on any desk, gas spring lift, fits two monitors.' },
  { seller: 's2', category: 'furniture', title: 'Floor lamp, warm light', priceCents: $(15), daysAgo: 2,
    description: 'Tall arc lamp, bulb included. Makes any dorm room feel less like a dorm room.' },
  { seller: 's3', category: 'furniture', title: 'Bedside table with drawer', priceCents: 0, daysAgo: 0,
    description: 'Free! Small scratch on the side. First to pick it up in EV gets it.' },
  { seller: 'admin', category: 'furniture', title: 'Rug, 5 x 8 ft, navy', priceCents: $(35), daysAgo: 8,
    description: 'Low pile, easy to vacuum. Professionally cleaned when I moved in.' },
  { seller: 's4', category: 'furniture', title: 'Bar stools, set of 2', priceCents: $(30), daysAgo: 17, sold: true,
    description: 'Counter height, black metal with wood seats.' },
  { seller: 's5', category: 'furniture', title: 'Full-length mirror', priceCents: $(20), daysAgo: 5,
    description: 'Leans on the wall or hangs on a door. Handy before recruiting events.' },

  // Electronics
  { seller: 'student', category: 'electronics', title: 'Dell 27" 4K monitor', priceCents: $(180), listedAtCents: $(220), daysAgo: 7,
    description: 'USB-C with charging, so one cable for your laptop. Stand and cables included. No dead pixels.' },
  { seller: 's2', category: 'electronics', title: 'AirPods Pro (2nd gen)', priceCents: $(120), daysAgo: 3,
    description: 'Work perfectly, new ear tips. Case has a few scuffs. Selling because I got a pair as a gift.' },
  { seller: 's3', category: 'electronics', title: 'Nintendo Switch OLED with 3 games', priceCents: $(260), daysAgo: 10,
    description: 'Mario Kart, Zelda and Smash. Two pairs of Joy-Cons. Great for section socials.' },
  { seller: 's4', category: 'electronics', title: 'Electric kettle, 1.7 L', priceCents: $(20), daysAgo: 4,
    description: 'Boils water in about 3 minutes and switches itself off. Great for tea, coffee and instant noodles during finals.' },
  { seller: 'leader', category: 'electronics', title: 'Kindle Paperwhite', priceCents: $(60), daysAgo: 14, sold: true,
    description: 'Waterproof, with a case. Holds every case reading you’ll ever get.' },
  { seller: 's5', category: 'electronics', title: 'Toaster, 2-slice', priceCents: $(15), daysAgo: 2,
    description: 'Wide slots that fit bagels. Works perfectly. Moving abroad and can’t take it.' },
  { seller: 'admin', category: 'electronics', title: 'iPad Air with Apple Pencil', priceCents: $(380), listedAtCents: $(450), daysAgo: 11,
    description: '64 GB, space gray, with keyboard case. My note-taking setup for two years.' },
  { seller: 's2', category: 'electronics', title: 'Bose SoundLink speaker', priceCents: $(55), daysAgo: 0,
    description: 'Loud enough for a pregame, small enough for a backpack. Charger included.' },
  { seller: 's3', category: 'electronics', title: 'Mini fridge', priceCents: $(40), daysAgo: 19, sold: true,
    description: '3.1 cubic feet with a small freezer. Quiet.' },

  // Books
  { seller: 's2', category: 'books', title: 'Microeconomics textbook', priceCents: 0, daysAgo: 2,
    description: 'Some highlighting in the first three chapters. Free to anyone who wants it.' },
  { seller: 'student', category: 'books', title: 'Case packets, Strategy core, Autumn 2026', priceCents: $(25), daysAgo: 5,
    description: 'All cases for STRAMGT core, with my notes in the margins. Saves you the printing.' },
  { seller: 's4', category: 'books', title: '"Good Strategy Bad Strategy", hardcover', priceCents: $(10), daysAgo: 9,
    description: 'Like new. Recommended by half the Strategy faculty.' },
  { seller: 's5', category: 'books', title: 'Finance core textbooks, bundle of 2', priceCents: $(40), listedAtCents: $(60), daysAgo: 13,
    description: 'Corporate finance and valuation. Light pencil notes. Will sell separately for $25 each.' },
  { seller: 'leader', category: 'books', title: 'Founder memoirs, box of 8', priceCents: $(20), daysAgo: 6,
    description: 'Shoe Dog, The Hard Thing About Hard Things, and more. Great for anyone thinking about starting something.' },
  { seller: 's3', category: 'books', title: 'Data and decisions course reader', priceCents: 0, daysAgo: 16, sold: true,
    description: 'Free, a few notes in pencil.' },

  // Clothing
  { seller: 's4', category: 'clothing', title: 'Navy suit, 40R', priceCents: $(120), daysAgo: 8,
    description: 'Wool, tailored once. Worn to two rounds of recruiting interviews and a wedding.' },
  { seller: 's5', category: 'clothing', title: 'Patagonia Nano Puff jacket, women’s M', priceCents: $(70), daysAgo: 4,
    description: 'Black, warm and packable. Perfect for Tahoe or a cold morning on the bike.' },
  { seller: 'student', category: 'clothing', title: 'Ski jacket and pants, men’s L', priceCents: $(90), listedAtCents: $(120), daysAgo: 12,
    description: 'Used one season. Waterproof, lots of pockets. Selling before the first Tahoe trip of the year.' },
  { seller: 's2', category: 'clothing', title: 'Formal dress, size 6, emerald', priceCents: $(60), daysAgo: 1,
    description: 'Worn once to a GSB formal. Floor length, dry cleaned.' },
  { seller: 'admin', category: 'clothing', title: 'GSB quarter-zip, size M', priceCents: $(30), daysAgo: 10,
    description: 'From orientation week. Bought two by mistake.' },
  { seller: 'leader', category: 'clothing', title: 'Running shoes, men’s 10', priceCents: $(35), daysAgo: 18, sold: true,
    description: 'About 50 miles on them.' },

  // Tickets
  { seller: 's3', category: 'tickets', title: 'Warriors vs Lakers, 2 tickets', priceCents: $(180), daysAgo: 3,
    description: 'Upper bowl, seats together. Price is for the pair. Can’t make it because of a group project deadline.' },
  { seller: 's4', category: 'tickets', title: 'Big Game tickets, pair', priceCents: $(90), listedAtCents: $(120), daysAgo: 11,
    description: 'Stanford section. Transferred through the official app.' },
  { seller: 's5', category: 'tickets', title: 'GSB Show, Friday night', priceCents: $(25), daysAgo: 2,
    description: 'One ticket at face value. Something came up.' },
  { seller: 'student', category: 'tickets', title: 'Caltrain monthly pass, December', priceCents: $(50), daysAgo: 0,
    description: 'Zones 1 to 3. I’m traveling most of the month.' },
  { seller: 'leader', category: 'tickets', title: 'SF Symphony, 2 tickets', priceCents: $(80), daysAgo: 7,
    description: 'Orchestra level, Saturday evening. Price for both.' },
  { seller: 'admin', category: 'tickets', title: 'Outside Lands 3-day pass', priceCents: $(300), daysAgo: 20, sold: true,
    description: 'General admission, transferable.' },

  // Housing
  { seller: 's2', category: 'housing', title: 'Winter quarter sublet, EV studio', priceCents: $(2100), daysAgo: 5,
    description: 'January to March while I’m on exchange. Furnished, utilities included, walk to the GSB. Price is per month.' },
  { seller: 's5', category: 'housing', title: 'Room in a 3-bedroom in Palo Alto', priceCents: $(1800), listedAtCents: $(2000), daysAgo: 14,
    description: 'Starting January. Two GSB housemates, near Caltrain. Price is per month, utilities split.' },
  { seller: 'leader', category: 'housing', title: 'Summer sublet, 1-bed near campus', priceCents: $(2400), daysAgo: 9,
    description: 'June to August, perfect if your internship is in the South Bay. Parking spot included. Price is per month.' },
  { seller: 's3', category: 'housing', title: 'Parking spot in EV, winter quarter', priceCents: $(150), daysAgo: 4,
    description: 'Covered spot. I’m abroad January to March. Price is per month.' },

  // Other
  { seller: 's4', category: 'other', title: 'Road bike, 54 cm', priceCents: $(220), listedAtCents: $(260), daysAgo: 10,
    description: 'Shimano 105, new tires in October. Lights and lock included. Gets you to Sand Hill and back.' },
  { seller: 'student', category: 'other', title: 'Snowboard with bindings, 156 cm', priceCents: $(140), daysAgo: 6,
    description: 'All-mountain board, waxed this month. Ready for Tahoe.' },
  { seller: 's2', category: 'other', title: 'Camping set: tent, 2 sleeping bags', priceCents: $(85), daysAgo: 13,
    description: '4-person tent and two bags rated to 30°F. Used on two trips to Big Sur.' },
  { seller: 'admin', category: 'other', title: 'Kitchen starter kit', priceCents: 0, daysAgo: 1,
    description: 'Free: pots, pans, a knife set, plates and mugs for four. Ideal for an incoming first year.' },
  { seller: 's5', category: 'other', title: 'Monstera plant, large', priceCents: $(25), daysAgo: 3,
    description: 'Healthy and about 4 ft tall, with the pot. Needs a new home with good light.' },
  { seller: 's3', category: 'other', title: 'Golf clubs, full set', priceCents: $(200), daysAgo: 21, sold: true,
    description: 'Right-handed, with bag. Good for the GSB golf club outings.' },
  { seller: 'leader', category: 'other', title: 'Yoga mat and blocks', priceCents: $(15), daysAgo: 0,
    description: 'Thick mat, two cork blocks and a strap. Barely used, sadly.' },
];

/** The description as saved: labeled as a sample at the end, in the data itself. */
export function sampleText(s: Pick<SampleListing, 'title' | 'description'>): { title: string; description: string } {
  return { title: s.title, description: `${s.description}\n\n${SAMPLE_DESCRIPTION_NOTE}` };
}

/**
 * Replaces the sample listings with fresh ones. By default the sellers are
 * the seed users; `sellers` gives other accounts instead (the sample sellers
 * on production, lib/marketplace/sample-sellers.ts). Each sample gets its
 * photo from public/marketplace-samples/ (samplePhotoUrl), so seeding costs no
 * Blob operations. Pass the photo store only to delete Blob photos that older
 * seeds uploaded.
 *
 * All or nothing: one transaction, under a lock, so two builds running at
 * once (a preview and production, say) can't interleave, and a failure
 * leaves the previous samples exactly as they were. It writes the rows
 * itself rather than through the store, because the store's per-student
 * limits (10 a day, 12 for sale) are for students, not for the seed.
 */
export async function seedListings(
  db: Db,
  {
    photos = null,
    now = new Date(),
    sellers,
  }: { photos?: PhotoStore | null; now?: Date; sellers?: Record<SellerKey, number> } = {},
): Promise<{ created: number; withPhoto: number }> {
  const ids = sellers ?? (await seedUserIds(db));
  // Oldest first, like real listings. Each gets a time of day too, so the
  // grid's "2 h ago" / "3 days ago" vary.
  const ordered = SAMPLE_LISTINGS.map((s, i) => ({ s, at: postedAt(now, s.daysAgo, i) })).sort(
    (a, b) => a.at.getTime() - b.at.getTime(),
  );
  const { created, withPhoto, oldPhotos } = await db.transaction(async (tx) => {
    await tx.query(`select pg_advisory_xact_lock(hashtext('marketplace:samples'))`);
    const oldPhotos = await deleteSamples(tx, Object.values(ids));
    let created = 0;
    let withPhoto = 0;
    for (const { s, at } of ordered) {
      const sellerId = ids[s.seller];
      const { title, description } = sampleText(s);
      const later = new Date(Math.min(now.getTime(), at.getTime() + DAY_MS));
      const firstPrice = s.listedAtCents ?? s.priceCents;
      const [{ id }] = await tx.query<{ id: number }>(
        `insert into listings (seller_id, title, description, category, price_cents, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $6) returning id`,
        [sellerId, title, description, s.category, firstPrice, at],
      );
      await tx.query('insert into listing_photos (listing_id, blob_url, position) values ($1, $2, 0)', [
        id,
        samplePhotoUrl(s.title, sellerId),
      ]);
      await tx.query('insert into listing_price_changes (listing_id, price_cents, changed_at) values ($1, $2, $3)', [id, firstPrice, at]);
      if (s.listedAtCents !== undefined) {
        // Marked down a day later, so Past prices has something to show.
        await tx.query('update listings set price_cents = $2, updated_at = $3 where id = $1', [id, s.priceCents, later]);
        await tx.query('insert into listing_price_changes (listing_id, price_cents, changed_at) values ($1, $2, $3)', [
          id,
          s.priceCents,
          later,
        ]);
      }
      if (s.sold) {
        await tx.query(`update listings set status = 'sold', sold_at = $2, updated_at = $2 where id = $1`, [id, later]);
      }
      created++;
      withPhoto++;
    }
    return { created, withPhoto, oldPhotos };
  });
  // Blob photos an older seed uploaded, deleted once the new samples are saved.
  for (const url of oldPhotos) await photos?.delete(url);
  return { created, withPhoto };
}

/**
 * Deletes the sample listings of these sellers. Only listings labeled as
 * samples: anything else the sellers posted stays. Returns how many were
 * deleted.
 */
export async function removeSampleListings(db: Db, sellerIds: number[], photos: PhotoStore | null = null): Promise<number> {
  const { removed, oldPhotos } = await db.transaction(async (tx) => {
    await tx.query(`select pg_advisory_xact_lock(hashtext('marketplace:samples'))`);
    const [{ n }] = await tx.query<{ n: number }>(`select count(*)::int as n from listings where ${SAMPLE_WHERE}`, [
      sellerIds,
      SAMPLE_DESCRIPTION_NOTE,
    ]);
    return { removed: n, oldPhotos: await deleteSamples(tx, sellerIds) };
  });
  for (const url of oldPhotos) await photos?.delete(url);
  return removed;
}

// The sellers' sample listings: the note at the end, or the old format
// (title "Sample: ...", note first).
const SAMPLE_WHERE = `seller_id = any($1)
  and (right(description, length($2)) = $2
       or (starts_with(title, 'Sample: ') and description like 'Sample listing for trying out GSB OS.%'))`;

/**
 * Deletes the sample listings (their photos and price history go with them)
 * and returns the uploaded photos they had, for deleting from Blob. Sample
 * photos are files in public/, not uploads, so they aren't returned.
 */
async function deleteSamples(tx: Db, sellerIds: number[]): Promise<string[]> {
  const photos = await tx.query<{ blob_url: string }>(
    `select blob_url from listing_photos where listing_id in (select id from listings where ${SAMPLE_WHERE})`,
    [sellerIds, SAMPLE_DESCRIPTION_NOTE],
  );
  await tx.query(`delete from listings where ${SAMPLE_WHERE}`, [sellerIds, SAMPLE_DESCRIPTION_NOTE]);
  return photos.map((p) => p.blob_url).filter((url) => !isSamplePhotoUrl(url));
}

const DAY_MS = 86_400_000;

/** `daysAgo` days before `now`, at a time of day picked from the listing's index (always in the past). */
function postedAt(now: Date, daysAgo: number, index: number): Date {
  const hoursEarlier = 1 + ((index * 5) % 10);
  return new Date(now.getTime() - daysAgo * DAY_MS - hoursEarlier * 3_600_000);
}
