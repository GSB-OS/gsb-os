-- Marketplace: listings and their photos.
-- Schema from docs/modules/marketplace.md ("Data model"), approved in #32 and
-- announced in the group chat. Shared migration: Yerbatyr reviews it before
-- it's merged to main.
--
-- No phone, address, payment or contact columns. Buyers contact the seller by
-- a mailto: to the seller's Stanford email, read from users. Photos live in
-- Vercel Blob; only their URLs are stored here.

create table listings (
  id           integer generated always as identity primary key,
  -- Deleting an account deletes the student's listings (CLAUDE.md rule 5).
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
  -- photo can only ever be on one listing (security audit SA-07).
  blob_url    text not null unique,
  -- Display order; 0 is the cover. At most 5 photos per listing.
  position    integer not null check (position between 0 and 4),
  unique (listing_id, position)
);
