// Listing photos in Vercel Blob: used whenever BLOB_READ_WRITE_TOKEN is set
// (connect a Blob store to the Vercel project and Vercel adds it). Without
// the token, photos.ts falls back to the in-memory placeholder.
//
// Vercel runs many server instances, so nothing important lives in memory:
// - Who uploaded a photo is in its pathname: listings/<userId>/<uuid>.<ext>.
// - Which listing it's on is the listing_photos table (blob_url unique).
// - Every upload is logged in listing_photo_uploads (who, when, and when it
//   was removed), so upload limits, abandoned-photo cleanup and the monthly
//   budget are read from the database, never by listing Blob. A removed
//   photo's row stays for 31 days, so removing a photo doesn't reset a limit.
//
// Blob operations are metered (on Vercel's Hobby plan, 2,000 "advanced"
// operations a month, and going over blocks Blob for 30 days), so each upload
// costs one put. (Grid thumbnails were dropped to save operations; photos
// uploaded with one still have it deleted along with them.) Deleting is free. Only
// account deletion lists the student's own folder (one operation, rarely), to
// also catch photos from before the log existed.
//
// Thumbnails: grid cards show a small copy of the cover (thumbs/<userId>/<uuid>.<ext>,
// the same name as the photo), because Hobby also caps Blob data transfer at
// 10 GB a month and full photos on every card would use it up. A thumbnail is
// never on a listing itself: it's found from its photo's URL (thumbnailUrl),
// deleted with its photo, and not counted toward upload limits.
//
// The same rules as the placeholder apply (photos.ts): a listing can only use
// photos its seller uploaded that aren't on another listing, and only those
// can be deleted along with it.

import { del, head, list, put } from '@vercel/blob';
import { PHOTO_BUDGET, PHOTOS_PAUSED, photosPerListing, recentUploads, uploadProblem, UPLOAD_LIMITS } from './limits.js';
import { LIMITS } from './validation.js';
/** How long a removed photo's log row is kept: past the 30-day budget window. */
const LOG_KEEP_DAYS = 31;
import type { Db } from './foundation.ts';
import type { PhotoStore, PutResult, StoredPhoto } from './photos.ts';

/** The parts of @vercel/blob this store uses (tests pass a fake). */
export type BlobClient = {
  put: (
    pathname: string,
    body: Blob,
    options: { access: 'public'; contentType: string; addRandomSuffix: boolean; cacheControlMaxAge: number },
  ) => Promise<{ url: string }>;
  del: (urls: string | string[]) => Promise<void>;
  head: (url: string) => Promise<{ uploadedAt: Date }>;
  list: (options: { prefix: string; cursor?: string; limit?: number }) => Promise<{
    blobs: { url: string; pathname: string; uploadedAt: Date }[];
    cursor?: string;
    hasMore: boolean;
  }>;
};

export const vercelBlob: BlobClient = { put, del, head, list };

const PREFIX = 'listings/';
const THUMB_PREFIX = 'thumbs/';
/**
 * Browsers and Vercel's CDN keep a photo for a year: a photo's URL never
 * changes (a new photo gets a new name), so repeat views cost no transfer.
 */
const CACHE_SECONDS = 365 * 24 * 60 * 60;
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

/** Who uploaded a photo, from its URL (listings/<userId>/<uuid>.<ext>), or null if it isn't a listing photo in Blob. */
export function uploaderOf(url: string): number | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.public.blob.vercel-storage.com')) return null;
  // Only the canonical spelling, so one photo can't appear under two URLs
  // (listing_photos.blob_url is unique by string).
  if (parsed.search || parsed.hash || parsed.href !== url) return null;
  const match = /^\/listings\/(\d{1,9})\/[0-9a-f-]{36}\.(jpg|png|webp|heic|heif)$/.exec(parsed.pathname);
  return match ? Number(match[1]) : null;
}

/** The grid's small copy of a listing photo in Blob, or null if the URL isn't one. */
export function thumbnailUrl(url: string): string | null {
  if (uploaderOf(url) === null) return null;
  const parsed = new URL(url);
  parsed.pathname = parsed.pathname.replace(`/${PREFIX}`, `/${THUMB_PREFIX}`);
  return parsed.href;
}

/** Each photo URL with its thumbnail's, for deleting both. Deleting a missing blob is a no-op. */
const withThumbnails = (urls: readonly string[]) => urls.flatMap((u) => [u, thumbnailUrl(u) ?? []].flat());

const STUDENT_SPACE_FULL = "You've reached the limit for photos. Delete a listing you don't need to add more.";
const TOO_MANY_AT_ONCE = 'Wait for your other photos to finish uploading, then try again.';
/** Uploads one student can have in progress on this instance. */
const IN_FLIGHT_MAX = 2;

export class BlobPhotoStore implements PhotoStore {
  readonly #db: () => Promise<Db>;
  readonly #blob: BlobClient;
  #inFlight = new Map<number, number>();

  constructor(db: () => Promise<Db>, blob: BlobClient = vercelBlob) {
    this.#db = db;
    this.#blob = blob;
  }

  async uploadProblem(uploaderId: number, _bytes: number, now = new Date()): Promise<string | null> {
    if (await this.overBudget(now)) return PHOTOS_PAUSED;
    const db = await this.#db();
    // Their unsaved photos past the expiry were abandoned: delete them now,
    // instead of scanning the whole store on a schedule.
    await this.#deleteExpired(db, now, uploaderId);
    const rows = await db.query<{ uploaded_at: Date | string; removed: boolean; on_listing: boolean }>(
      `select u.uploaded_at, u.removed_at is not null as removed,
              exists (select 1 from listing_photos p where p.blob_url = u.blob_url) as on_listing
         from listing_photo_uploads u
        where u.uploader_id = $1
          and (u.removed_at is null or u.uploaded_at > $2::timestamptz - interval '1 hour')`,
      [uploaderId, now],
    );
    const stored = rows
      .filter((r) => !r.removed)
      .map((r) => ({ uploaderId, listingId: r.on_listing ? 0 : null, createdAt: new Date(r.uploaded_at) }));
    const uploadTimes = recentUploads(
      rows.map((r) => new Date(r.uploaded_at)),
      now,
    );
    const problem = uploadProblem({ uploadTimes, photos: stored }, now);
    if (problem) return problem;
    return stored.length >= UPLOAD_LIMITS.totalMax ? STUDENT_SPACE_FULL : null;
  }

  /**
   * Whether the site-wide photo budget for the free plan is used up
   * (PHOTO_BUDGET): the Blob operations every upload in the last 30 days cost,
   * removed or not (1, plus 1 with a thumbnail); and every photo stored on a listing.
   */
  async overBudget(now = new Date()): Promise<boolean> {
    const { ops, stored } = await this.#usage(now);
    return ops >= PHOTO_BUDGET.opsPer30Days || stored >= PHOTO_BUDGET.storedMax;
  }

  async photosPerListing(now = new Date()): Promise<number> {
    return photosPerListing((await this.#usage(now)).ops, LIMITS.photosMax);
  }

  /** Blob operations uploads used in the last 30 days, and photos stored on listings. */
  async #usage(now: Date): Promise<{ ops: number; stored: number }> {
    const [row] = await (await this.#db()).query<{ ops: number | string; stored: number | string }>(
      `select (select coalesce(sum(1 + with_thumbnail::int), 0) from listing_photo_uploads
                where uploaded_at > $1::timestamptz - interval '30 days') as ops,
              (select count(*) from listing_photos) as stored`,
      [now],
    );
    return { ops: Number(row.ops), stored: Number(row.stored) };
  }

  beginUpload(uploaderId: number): { ok: true; done: () => void } | { ok: false; error: string } {
    const current = this.#inFlight.get(uploaderId) ?? 0;
    if (current >= IN_FLIGHT_MAX) return { ok: false, error: TOO_MANY_AT_ONCE };
    this.#inFlight.set(uploaderId, current + 1);
    let finished = false;
    return {
      ok: true,
      done: () => {
        if (finished) return;
        finished = true;
        const left = (this.#inFlight.get(uploaderId) ?? 1) - 1;
        if (left > 0) this.#inFlight.set(uploaderId, left);
        else this.#inFlight.delete(uploaderId);
      },
    };
  }

  async put(photo: StoredPhoto, uploaderId: number, now = new Date(), thumbnail?: StoredPhoto): Promise<PutResult> {
    const problem = await this.uploadProblem(uploaderId, photo.bytes.byteLength, now);
    if (problem) return { ok: false, error: problem };
    const ext = EXTENSIONS[photo.contentType];
    if (!ext) return { ok: false, error: "That photo isn't a JPG, PNG, WebP or HEIC file. Pick a different one." };
    const name = `${uploaderId}/${crypto.randomUUID()}.${ext}`;
    const { url } = await this.#putBlob(PREFIX + name, photo);
    // Same type only, so thumbnailUrl can find it from the photo's name. Without
    // one, the grid falls back to the photo itself (CoverImage).
    let withThumbnail = false;
    if (thumbnail && thumbnail.contentType === photo.contentType) {
      try {
        await this.#putBlob(THUMB_PREFIX + name, thumbnail);
        withThumbnail = true;
      } catch {
        // The photo is saved; a missing thumbnail only costs some transfer.
      }
    }
    try {
      const db = await this.#db();
      await db.query(
        'insert into listing_photo_uploads (uploader_id, blob_url, uploaded_at, with_thumbnail) values ($1, $2, $3, $4)',
        [uploaderId, url, now, withThumbnail],
      );
      // Old removed rows are no longer counted anywhere.
      await db.query(
        `delete from listing_photo_uploads
          where removed_at is not null and uploaded_at < $1::timestamptz - make_interval(days => $2::int)`,
        [now, LOG_KEEP_DAYS],
      );
    } catch (e) {
      // Not logged means not limited or cleaned up: don't keep it.
      await this.#blob.del(withThumbnails([url]));
      throw e;
    }
    return { ok: true, url };
  }

  async canAttach(url: string, userId: number, listingId: number | null): Promise<boolean> {
    if (uploaderOf(url) !== userId) return false;
    if (await this.#onOtherListing(url, listingId)) return false;
    // It has to be a photo this student really uploaded and hasn't removed
    // (not just a well-formed URL), or one already on this listing (photos
    // from before the upload log existed).
    const rows = await (await this.#db()).query(
      `select 1 from listing_photo_uploads where blob_url = $1 and uploader_id = $2 and removed_at is null
       union all
       select 1 from listing_photos where blob_url = $1 and $3::integer is not null and listing_id = $3::integer`,
      [url, userId, listingId],
    );
    return rows.length > 0;
  }

  async attach(urls: readonly string[], listingId: number, userId: number): Promise<boolean> {
    // The claim itself is the listing_photos row (blob_url unique), written in
    // the listing's transaction; this re-checks ownership.
    for (const url of urls) if (!(await this.canAttach(url, userId, listingId))) return false;
    return true;
  }

  async isOnListing(url: string, listingId: number): Promise<boolean> {
    // Safe to delete with this listing: a listing photo in this store that no
    // other listing uses. (When editing, a removed photo's row is already gone.)
    return uploaderOf(url) !== null && !(await this.#onOtherListing(url, listingId));
  }

  async deleteUnattached(url: string, userId: number): Promise<boolean> {
    if (uploaderOf(url) !== userId) return false;
    if ((await this.#onAnyListing([url])).size > 0) return false;
    const db = await this.#db();
    // Marked removed rather than deleted, so it still counts toward the hourly limit.
    const marked = await db.query(
      `update listing_photo_uploads set removed_at = $3
        where blob_url = $1 and uploader_id = $2 and removed_at is null returning id`,
      [url, userId, new Date()],
    );
    if (marked.length === 0) return false;
    await this.#blob.del(withThumbnails([url]));
    return true;
  }

  async delete(url: string): Promise<void> {
    if (uploaderOf(url) === null) return;
    await this.#blob.del(withThumbnails([url]));
    await (await this.#db()).query(
      'update listing_photo_uploads set removed_at = $2 where blob_url = $1 and removed_at is null',
      [url, new Date()],
    );
  }

  async deleteAllByUploader(userId: number): Promise<number> {
    // Listing their folder (one operation, only on account deletion) also
    // catches photos uploaded before the upload log existed.
    const listed = (await this.#listAll(`${PREFIX}${userId}/`)).map((b) => b.url);
    const db = await this.#db();
    const logged = (
      await db.query<{ blob_url: string }>(
        'select blob_url from listing_photo_uploads where uploader_id = $1 and removed_at is null',
        [userId],
      )
    ).map((r) => r.blob_url);
    const urls = [...new Set([...listed, ...logged])];
    if (urls.length > 0) await this.#blob.del(withThumbnails(urls));
    await db.query('update listing_photo_uploads set removed_at = $2 where uploader_id = $1 and removed_at is null', [
      userId,
      new Date(),
    ]);
    return urls.length;
  }

  /** Deletes every expired unsaved photo, from the upload log (no Blob list). */
  async deleteExpiredUnattached(now = new Date()): Promise<number> {
    return this.#deleteExpired(await this.#db(), now, null);
  }

  /** Deletes expired unsaved photos: one student's, or everyone's (null). */
  async #deleteExpired(db: Db, now: Date, uploaderId: number | null): Promise<number> {
    const rows = await db.query<{ blob_url: string }>(
      `update listing_photo_uploads u set removed_at = $1
        where u.removed_at is null
          and ($2::integer is null or u.uploader_id = $2::integer)
          and u.uploaded_at < $1::timestamptz - make_interval(secs => $3::double precision)
          and not exists (select 1 from listing_photos p where p.blob_url = u.blob_url)
        returning u.blob_url`,
      [now, uploaderId, UPLOAD_LIMITS.unattachedTtlMs / 1000],
    );
    const urls = rows.map((r) => r.blob_url);
    if (urls.length > 0) await this.#blob.del(withThumbnails(urls));
    return urls.length;
  }

  #putBlob(pathname: string, photo: StoredPhoto) {
    return this.#blob.put(pathname, new Blob([photo.bytes], { type: photo.contentType }), {
      access: 'public',
      contentType: photo.contentType,
      addRandomSuffix: false,
      cacheControlMaxAge: CACHE_SECONDS,
    });
  }

  async #listAll(prefix: string) {
    const blobs: { url: string; pathname: string; uploadedAt: Date }[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.#blob.list({ prefix, cursor, limit: 1000 });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return blobs;
  }

  async #onAnyListing(urls: readonly string[]): Promise<Set<string>> {
    if (urls.length === 0) return new Set();
    const rows = await (await this.#db()).query<{ blob_url: string }>(
      'select blob_url from listing_photos where blob_url = any($1::text[])',
      [urls],
    );
    return new Set(rows.map((r) => r.blob_url));
  }

  async #onOtherListing(url: string, listingId: number | null): Promise<boolean> {
    const rows = await (await this.#db()).query(
      'select 1 from listing_photos where blob_url = $1 and ($2::integer is null or listing_id <> $2::integer)',
      [url, listingId],
    );
    return rows.length > 0;
  }
}
