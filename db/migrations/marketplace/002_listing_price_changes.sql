-- Marketplace: a listing's past prices, so its page can show markdowns and
-- markups over time (feature request after user test 1).
-- Shared migration: announced in the group chat, and Yerbatyr reviews it
-- before it's merged to main.
--
-- One row each time a listing's price is set: when it's created and whenever
-- an edit changes the price. Only prices and dates, nothing about people.
-- Deleted with the listing, and so with the seller's account (CLAUDE.md rule 5).

create table listing_price_changes (
  id           integer generated always as identity primary key,
  listing_id   integer not null references listings (id) on delete cascade,
  -- Whole cents, same range as listings.price_cents. 0 means free.
  price_cents  integer not null check (price_cents between 0 and 10000000),
  -- Null only for the price a listing had before this table existed (its
  -- first price change after the migration records it), since when it was
  -- set isn't known.
  changed_at   timestamptz
);

-- A listing's history, oldest first.
create index listing_price_changes_listing_idx on listing_price_changes (listing_id, id);
