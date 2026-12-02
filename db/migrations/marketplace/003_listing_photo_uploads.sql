-- Marketplace: a log of photo uploads to Vercel Blob.
-- Shared migration: announced in the group chat, and Yerbatyr reviews it
-- before it's merged to main.
--
-- Why: the free Hobby plan allows 2,000 Blob "advanced operations" a month.
-- Each upload used to cost 3 (a list of the student's photos to check their
-- limits, the photo, its thumbnail). Keeping that record here instead cuts it
-- to 2, and lets the monthly budget count every upload exactly, including
-- photos removed or abandoned in a form.
--
-- Only the photo's URL, who uploaded it and when. Deleted with the account.

create table listing_photo_uploads (
  id           integer generated always as identity primary key,
  uploader_id  integer not null references users (id) on delete cascade,
  blob_url     text not null unique,
  uploaded_at  timestamptz not null,
  -- Whether a grid thumbnail was stored too (cover photos only): each upload
  -- costs 1 Blob operation, plus 1 for its thumbnail. The budget sums these.
  with_thumbnail boolean not null default false,
  -- When the photo was deleted from Blob. The row is kept for 31 days so the
  -- hourly limit and the monthly budget still count it, then it's purged.
  removed_at   timestamptz
);

-- A student's uploads (limits, cleanup); the site's uploads by date (budget).
create index listing_photo_uploads_uploader_idx on listing_photo_uploads (uploader_id, uploaded_at);
create index listing_photo_uploads_uploaded_idx on listing_photo_uploads (uploaded_at);
