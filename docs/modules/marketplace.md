# Marketplace module: plan

**Owner:** Arjun · **Branch:** `feature/marketplace` (later pieces get their own
branches, e.g. `feature/marketplace-photos`) · **Reviewer:** TBD (see open items
in [`../project-brief.md`](../project-brief.md)) · **Issue:** #11

**Status (2026-12-02):** v1 is merged to `main`, including photos in Vercel
Blob, the redesign and search, sample listings and grid thumbnails. Left: check
it on a preview deployment (Git previews are blocked for the owner's commits),
screenshots, and past prices (#131, waiting on its migration review).

Students buy and sell from each other: furniture when moving out, textbooks,
electronics, tickets. Replaces the "for sale" posts scattered across Slack
channels and class email lists. The site only connects buyer and seller; the
sale itself happens in person, outside the site.

## Scope

| v1 (this module) | Not in v1 |
|---|---|
| Any signed-in student creates, edits and deletes their own listings | In-app payments or checkout |
| Title, description, category, price (0 = free) | Chat or messages between students |
| Up to 5 photos per listing in Vercel Blob; the first is the cover | Shipping or delivery |
| Public grid of active listings, newest first, filterable by category | Offers, bidding or price negotiation |
| Listing page with photos, details and the seller's name | Phone numbers or addresses, anywhere |
| "Contact seller": a `mailto:` to the seller's Stanford email | Reviews or ratings of sellers |
| Mark as sold (and relist); sold listings leave the public grid | Search beyond title and description |
| "My listings" page with active and sold tabs | **Stretch:** "interested" count on listings |
| Admin can remove any listing | |
| **Stretch, built:** text search over title and description (`?q=`) | |
| **Proposed for v1 (draft #131):** past prices on a listing, with markdowns and markups (user test 1) | |

Stretch items are built only if the v1 rows are merged and working on preview.

**v2 ideas** (not built in v1):

- **WhatsApp.** A "Share on WhatsApp" button on each listing (it opens the
  student's own WhatsApp with the title, price and link filled in), and/or a
  link to the GSB buy/sell WhatsApp group. Raised 2026-11-28 and deferred:
  contact between students is by Stanford email only and WhatsApp works by
  phone number (CLAUDE.md hard rule 1), and a group invite link on the site
  would reach anyone who signs up with any Stanford email. It needs the
  team's OK, and the group admin's for the link. WhatsApp can't post to a
  group from a website automatically, so sharing would always be by hand.

## Week 8/9 target (issue #11)

1. ✅ Marketplace migration (`listings`, `listing_photos`) reviewed by Yerbatyr
   and merged (#75).
2. ✅ `/marketplace/new`: create a listing with a title, category, price and one
   or more photos. Photos upload to Vercel Blob; the database stores the URL
   (#125).
3. ✅ `/marketplace`: the public grid shows the new listing (cover photo, title,
   price).
4. Merged to `main`. **Still to do:** confirm it works on the preview
   deployment and add a screenshot, which closes #11.

The listing page, contact seller, mark as sold and "My listings" follow in
phase 3.

## Data model

These tables are in **`db/migrations/marketplace/001_create_listings.sql`**
and their types in the **shared `lib/types.ts`** (`ListingCategory`,
`ListingStatus`, `Listing`). The schema was approved in #32 and announced in
the group chat before the migration PR. `users` is Yerbatyr's table;
Marketplace only references it, and reads the seller's name and email from
it instead of copying them.

Matches the foundation as merged in #31: `users.id` is an integer identity
column and `users.email` is a plain, lowercased Stanford address, so the
contact link can be built from it directly.

```sql
create table listings (
  id           integer generated always as identity primary key,
  -- Deleting an account deletes the student's listings (data rule).
  seller_id    integer not null references users (id) on delete cascade,
  title        text not null check (length(trim(title)) between 1 and 100),
  description  text not null default '' check (length(description) <= 2000),
  category     text not null check (category in
                 ('furniture', 'electronics', 'books', 'clothing',
                  'tickets', 'housing', 'other')),
  -- Whole cents, so there's no rounding. 0 means free. Max $100,000.
  price_cents  integer not null check (price_cents between 0 and 10000000),
  status       text not null default 'active' check (status in ('active', 'sold')),
  sold_at      timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- sold_at is set exactly when the listing is sold.
  check ((status = 'sold') = (sold_at is not null))
);

-- Public grid: active listings, newest first, optionally by category.
create index listings_active_idx on listings (category, created_at desc) where status = 'active';
-- "My listings".
create index listings_seller_idx on listings (seller_id);

create table listing_photos (
  id          integer generated always as identity primary key,
  listing_id  integer not null references listings (id) on delete cascade,
  -- The image lives in Vercel Blob; only its URL is stored. Unique, so a
  -- photo can only ever be on one listing (see "Photo ownership").
  blob_url    text not null unique,
  -- Display order; 0 is the cover. At most 5 photos per listing.
  position    integer not null check (position between 0 and 4),
  unique (listing_id, position)
);
```

There is deliberately **no phone, address or contact column**. Contact is the
seller's Stanford email from `users`, shown only to signed-in students. Admin
"remove listing" is a plain delete (photos cascade).

Proposed additions to `lib/types.ts`:

```ts
export type ListingCategory =
  | 'furniture' | 'electronics' | 'books' | 'clothing'
  | 'tickets' | 'housing' | 'other';

export type Listing = {
  id: number;
  sellerId: number;
  title: string;
  description: string;
  category: ListingCategory;
  priceCents: number;
  status: 'active' | 'sold';
  soldAt: string | null;
  createdAt: string;
  updatedAt: string;
  photos: { url: string; position: number }[];
};
```

**Data rules that apply here:**
- No phone numbers or addresses. The description field says "Don't include
  your phone number or address. Buyers will email you." Validation rejects a
  title or description that contains something shaped like a US phone number
  or a street address, with a message saying why.
- Photos go to Vercel Blob under the `listings/` prefix; the database stores
  only the URL.
- Deleting a user deletes their listings and photo rows (cascade). The Blob
  files are not removed by the cascade, so Marketplace exports
  `deleteMarketplaceDataForUser(userId)` (`lib/marketplace/account.ts`) for the account-deletion code to call
  first (see questions below).
- Only signed-in students can see listings and seller emails; the site is
  behind Stanford login.

## Pages and routes

| Route | What it shows | Phase |
|---|---|---|
| `/marketplace` | Grid of active listings, newest first; category filter in the URL (`?category=books`) | 2 |
| `/marketplace/new` | Create listing form with photo upload | 2 |
| `/marketplace/[id]` | Photos, title, price, category, description, seller name and "Contact seller"; owner sees Edit, Mark as sold, Delete; admin sees Remove listing | 3 |
| `/marketplace/[id]/edit` | Edit form (owner only); removing a photo also deletes it from Blob | 3 |
| `/marketplace/mine` | My listings: Active and Sold tabs, Mark as sold, Relist | 3 |

"Contact seller" is a `mailto:` with the subject filled in ("GSB OS: IKEA
desk"). The email is also shown as text in case the mail link doesn't open.
A sold listing still opens from an old link, with a "Sold" banner and no
Contact button.

## Code layout (follows the foundation's conventions)

```
app/marketplace/page.tsx               grid (replaces the ComingSoon stub)
app/marketplace/new/page.tsx           create form
app/marketplace/[id]/page.tsx          listing page
app/marketplace/[id]/edit/page.tsx     edit form
app/marketplace/mine/page.tsx          my listings
lib/marketplace/queries.ts             read queries (grid, listing, my listings)
lib/marketplace/actions.ts             server actions: create, edit, mark sold, relist, delete
lib/marketplace/validation.ts          input validation (title, price, category, description, photos)
lib/marketplace/photos.ts              Vercel Blob upload and delete helpers
lib/marketplace/format.ts              price formatting ($40, Free), mailto builder
components/marketplace/*               ListingCard, CategoryFilter, PhotoPicker, ...
db/migrations/marketplace/001_create_listings.sql
tests/marketplace/*                    node --test specs
```

Shared files (`lib/types.ts`, migrations, seed script) are touched only via
announced, reviewed changes. For the home dashboard, `lib/marketplace/queries.ts`
can export `getLatestListings(limit)` if Yerbatyr wants a "New in Marketplace"
tile.

## Server rules (and what the tests check)

- Only signed-in users can see listings or create one. Only the seller can
  edit, mark as sold, relist or delete a listing; an admin can remove any
  listing. Checked on the server with `currentUser()` from `lib/auth`, not just
  by hiding buttons.
- Validation runs on the server: title 1–100 characters; description up to
  2,000; category is one of the seven; price is a number from 0 to 100,000
  dollars with at most two decimals ("25", "25.50", "$1,200"); an empty price
  or "0" means free, as the help text says ("Leave empty if it's free."); at most 5
  photos, JPG, PNG, WebP or HEIC, 5 MB each.
- The public grid shows only `active` listings. Marking as sold sets `status`
  and `sold_at` together; relisting clears both.
- Price is stored in cents and shown as "$40", "$25.50" or "Free", following
  the formats table in the writing guide.
- If a photo upload fails, the form keeps what the student typed and says
  "That photo didn't upload. Try again or pick a smaller file."
- Deleting a listing deletes its photos from Blob, then the rows.
- Deleting a user removes their listings and photo rows (cascade).
- Empty states, from the writing guide: "Nothing for sale yet. Moving out or
  upgrading? Create the first listing." on the grid; "You haven't listed
  anything yet." on My listings; "No books listed right now." for an empty
  category.
- Errors show a friendly message, never a stack trace.

Tests run with `node --test` (`npm test`) against PGlite, so validation,
permissions, the sold/active rule and the account-deletion cascade are tested
against real SQL. Blob calls are behind a small interface so tests use an
in-memory fake and never upload files.

## Photo ownership

Every photo records who uploaded it and which listing it's on. Creating or
editing a listing only accepts photos the seller uploaded that aren't on a
different listing, so one student can never attach, or later delete, another
student's photo. Deleting a listing only deletes the photos on that listing.
With Vercel Blob, the uploader's id goes in the pathname
(`listings/<userId>/<uuid>`) and `listing_photos.blob_url` is `unique`.

## Cost controls

Photo uploads are the main thing in Marketplace that costs money as it grows
(Vercel Blob storage and transfer, and memory until then); listings are the
other. The limits live in `lib/marketplace/limits.js` (and the per-student
memory and in-progress caps in `lib/marketplace/photos.ts`):

| Control | Limit | Why |
|---|---|---|
| Upload size | 5 MB per photo. The request must say its size, and the body is read with a hard cap. | A client can't make the server read a huge body by leaving out or faking `Content-Length`. |
| File type | JPG, PNG, WebP or HEIC, checked from the file's first bytes. | The type the browser declares can't be trusted. |
| Upload rate | 20 photos per student per rolling hour, counted in a log so deleting a photo doesn't reset it | Room for a few listings and retries, not a script. |
| Waiting photos | 5 uploaded but not yet on a listing, per student. Remove in the form deletes one. | One listing's worth. Stops a script from uploading without ever saving a listing. |
| Unattached expiry | Deleted after 1 hour | Frees photos from abandoned forms. |
| Photo size | Shrunk in the browser to 1024 px, WebP at quality 0.75 (about 60-150 KB) | See "Photo storage" |
| Sold listings' photos | Deleted 15 days after the sale | See "Photo storage" |
| Total per student | 60 photos (5 per listing × 12 listings) | Bounds storage per student. |
| Removed photos | Deleted from storage when a listing is deleted or a photo is removed while editing | No orphaned files. |
| Checked before reading | The rate, waiting and total limits, and the student's space, are checked before the upload body is read, and each student can have at most 2 uploads in progress (the form queues the rest) | A refused upload costs no memory (SA-31) |
| Memory per student (placeholder) | 25 MB per student, out of 200 MB shared, until photos move to Blob | One student can't fill everyone's photo memory (SA-31) |
| Listings for sale | 12 per student at once; relisting a sold one counts | Matches the 60-photo total; stops one student flooding the grid (SA-32) |
| New listings | 10 per student in any 24 hours, counted from the listings table (same as Events) | Stops a script posting in a loop (SA-32) |
| Grid page size | 24 listings per page, on numbered pages (`?page=2`): "Page 2 of 3 · listings 25–42 of 42", then Previous, the page numbers and Next. Links land on the grid. A page past the end goes to the last one, and ?page= is capped at 999 | No unbounded queries or pages (SA-32) |
| Request origin | Upload and delete routes refuse requests whose `Origin` isn't this site | Defense in depth against cross-site requests (SA-27). |
| Request body on Vercel | Vercel functions accept bodies up to 4.5 MB, so until Blob client uploads land, photos between 4.5 and 5 MB fail on preview | Blob client uploads (`handleUpload` with `maximumSizeInBytes` and `allowedContentTypes`) send photos straight to Blob, so the 5 MB limit works there. |

## Photo storage (sized for about 800 students)

**Where photos live.** With `BLOB_READ_WRITE_TOKEN` set, photos go to Vercel
Blob (`lib/marketplace/blob-photos.ts`) at `listings/<userId>/<uuid>.<ext>`
and are kept for good. Without it (local development, or before the store is
connected) they stay in server memory and the grid says so. To turn Blob on:
Vercel dashboard, project `gsb-os`, Storage, Create, Blob, connect it to
Preview and Production. Vercel adds the token, and the next deploy uses it.
No code change is needed.

Two rules keep photo storage small as the whole class uses Marketplace:

1. **Photos are shrunk in the browser before upload** (`lib/marketplace/compress.ts`):
   longest side at most 1024 px, re-encoded as WebP at quality 0.75 (JPEG where
   the browser can't write WebP). A 3-5 MB phone photo becomes about
   150-400 KB. Re-encoding also strips EXIF metadata, including GPS location.
   Because the size is checked after shrinking, students can pick large phone
   photos that used to be refused. If the browser can't read a file (HEIC
   outside Safari), the original is uploaded and the 5 MB limit applies.
2. **Photos of sold listings are deleted 15 days after the sale**
   (`PHOTO_RETENTION` in `lib/marketplace/limits.js`, run by
   `lib/marketplace/cleanup.ts`). The listing stays in My listings and at its
   link, without photos. Relisting within 15 days keeps them. The cleanup runs
   from the upload route at most once an hour per server: storage only grows
   on upload, so no scheduled job is needed.

Estimate at about 300 KB per photo:

| Case | Photos stored | Storage |
|---|---|---|
| Typical: 200 of 800 students selling at once, 2 listings each, 3 photos | 1,200 | about 360 MB |
| Busy (move-out week): 400 selling, 4 listings each, 4 photos | 6,400 | about 1.9 GB |
| Ceiling: every student at the 12-listing cap with 5 photos | 48,000 | about 14 GB (not realistic) |

Without these two rules, the typical case would be roughly 4 GB and growing
with every sale.

**Vercel plan limits (checked 2026-12-01).** The Blob store `gsb-os-photos`
is on Yerbatyr's team. The team stays on the free Hobby plan (owner's
decision, 2026-11-28 and 2026-12-01). Each month Hobby includes 1 GB of Blob
storage, 2,000 advanced operations (uploads and lists), 10,000 simple
operations (reads the CDN hasn't cached) and 10 GB of data transfer.
Deleting is free. Going over any of them **blocks Blob** instead of billing,
and every photo on the site stops loading. So the app guards each one:

| Limit | Guard |
|---|---|
| 2,000 advanced operations | Each photo upload costs 1 (no grid thumbnails, so a 2-photo listing costs 2). Limits and cleanup are read from the upload log in the database (`listing_photo_uploads`), so no upload lists Blob. Once 900 operations are used in 30 days (half the budget), new listings get **up to 2 photos instead of 5**, so the rest stretches to about 450 more 2-photo listings; uploads pause at 1,800, leaving 200 for account deletions (one list each). A quiet month keeps 5 photos; a busy one still fits about 800 listings with 2 photos. |
| 1 GB storage | Photos are shrunk in the browser (1024 px, WebP, about 60-150 KB). Uploads pause at 5,000 photos stored. Sold listings' photos are deleted after 15 days. Thumbnails add about 15-25 KB each. |
| 10 GB data transfer | Photos are small (1024 px, about 60-150 KB) and grid cards load lazily, so 10 GB covers roughly 15,000+ grid visits a month. Photos are cached by browsers and the CDN for a year (their URLs never change), so repeat visits cost nothing. Grid thumbnails were dropped: each cost a Blob operation, and the operation limit is the tighter one. |
| 10,000 simple operations | Mostly CDN cache hits, which don't count, thanks to the year-long cache. |

Listings can still be posted without photos while uploads are paused. Check
the Blob section of the Vercel Usage tab weekly: Hobby doesn't warn before
blocking. On Pro, usage beyond the included amount is billed at a few cents
instead (about $5 per million advanced operations, $0.023 per GB).

## Seed data

`npm run db:seed`, then `npm run marketplace:seed` (lib/marketplace/seed.ts):
about 50 made-up listings from the seed users, so the Marketplace looks like a
real one in demos and user tests. They cover every category, are spread over
the last three weeks, and include free items, markdowns (Past prices) and sold
items. Running it again replaces them.

- Each sample's description ends with "(Sample listing for trying out GSB OS.
  It isn't real.)". Titles read naturally. Only seed users' listings carrying
  that note are replaced, so anything else stays.
- Made-up content only: no real people, phone numbers or addresses (the seed
  test runs every sample through the contact-details check).
- Dev and preview databases only: it uses db:seed's check (`SEED_ALLOWED=1`,
  not production, not `PRODUCTION_DATABASE_HOST`). A database that isn't on
  this machine also needs `MARKETPLACE_SEED_ALLOW_HOST=<host>`.
- Each sample has a real photo of that kind of item, a static file in
  `public/marketplace-samples/` named after its title (credits in its
  `CREDITS.md`, all CC0 or public domain). They're served by the site itself,
  so seeding costs no Blob operations. A new sample needs a new photo there;
  the seed test checks every sample has one.

**On production and previews** the samples are put there by every Vercel
build (`scripts/marketplace-samples.ts`, in `vercel-build` after the
migrations), so the live Marketplace never looks empty:

- They belong to seven **sample sellers** (`lib/marketplace/sample-sellers.ts`),
  made-up accounts with the seed users' names. Their emails end in
  `@samples.gsb-os.invalid`, so Google sign-in can never match one, and they
  have no password: nobody can sign in as them.
- Each build replaces them, so their posted dates stay fresh. Their photos
  are the static files above, so builds spend no Blob operations.
- They're labeled: a **Sample** chip in the grid and on the listing page, and
  instead of Contact seller a note that there's no seller to contact
  (`lib/marketplace/samples.ts` spots them by the note at the end).
- `MARKETPLACE_SAMPLES=off` in the Vercel project removes them on the next
  build. The step never fails a build: if it can't run, the build log says so
  and the deploy goes on.

## Phases

| Phase | Work | Depends on |
|---|---|---|
| **1: done** | This plan (#32); validation and price-format helpers with tests (#33) | Nothing |
| **2: issue #11, merged** | Grid and create form (#34); migration and Postgres listing store (#75); photos in Vercel Blob (#125). Left: check on preview, then close #11 | Git-triggered previews |
| **3: done** | Listing page with Contact seller; edit; mark as sold and relist; My listings; admin remove (#35, #37) | Phase 2 merged |
| **4: polish + stretch, mostly done** | Limits and paged grid (#103); redesign and text search (#123); photo shrinking and sold-photo cleanup (#124); phone polish (#126); sample listings (#130); grid thumbnails for the free plan (#132); account-deletion Blob cleanup (wired in `lib/auth/delete-account.ts`). Left: screenshots, the "interested" count (stretch) | Nothing |
| **5: proposed** | Past prices (#131, draft) | Group-chat announcement and Yerbatyr's review of migration 002 |

Each phase is one or more small PRs, each with a screenshot and one approval.

## Decisions (defaults until the owner says otherwise)

| Question | Default |
|---|---|
| Who can sell? | Any signed-in student |
| Photos per listing | Up to 5 (matches the writing guide); the first is the cover; photos are optional |
| Categories | Furniture, electronics, books, clothing, tickets, housing, other |
| Price | Whole cents; 0 shows as "Free"; no negotiation fields |
| Sold listings | Kept with status `sold`; hidden from the grid; still open from a link with a "Sold" banner |
| How buyers contact sellers | `mailto:` to the seller's Stanford email; no in-app messages |
| Admin removal | Hard delete of the listing and its photos |
| Seller deletes their account | Listings and photos are deleted |

## Questions for the foundation owner (Yerbatyr), now answered

- **Vercel Blob:** answered. One store, `gsb-os-photos`, created 2026-11-28 on
  Yerbatyr's team and connected to preview and production; Marketplace uses
  the `listings/` and `thumbs/` prefixes.
- **Account deletion and Blob:** answered. `lib/auth/delete-account.ts` calls
  `deleteMarketplaceDataForUser` before deleting the user.
- **Admin page:** for now, "Remove listing" is on the listing page for admins.

The original questions, for the record:

- **Vercel Blob:** one shared store for the project, with path prefixes per
  module (`listings/`, `events/`)? Who creates it and adds
  `BLOB_READ_WRITE_TOKEN` to the preview and production environments?
- **Account deletion and Blob:** the cascade deletes listing rows but not the
  image files. Should account deletion call
  `deleteMarketplaceDataForUser(userId)` (`lib/marketplace/account.ts`) from Marketplace before deleting the
  user?
- **Admin page:** should "remove listing" live on the admin page, the listing
  page, or both?
