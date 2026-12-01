// Listing photos in Vercel Blob: used whenever BLOB_READ_WRITE_TOKEN is set
// (connect a Blob store to the Vercel project and Vercel adds it). Without
// the token, photos.ts falls back to the in-memory placeholder.
//
// Vercel runs many server instances, so nothing important lives in memory:
// - Who uploaded a photo is in its pathname: listings/<userId>/<uuid>.<ext>.
// - Which listing it's on is the listing_photos table (blob_url unique).
// - Upload limits are counted from the student's photos in the store, plus
//   photos this instance deleted with Remove in the last hour (so removing a
//   photo right after uploading it doesn't reset the hourly limit).
//
// Blob operations are metered (on Vercel's Hobby plan, 2,000 "advanced"
// operations a month, and going over blocks Blob for 30 days), so each upload
// costs three: one list of the student's own photos, reused by put() and also
// used to delete their abandoned unsaved photos, the photo's put, and its
// thumbnail's put. Deleting is free. Nothing lists the whole store on a schedule.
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
import { PHOTO_BUDGET, PHOTOS_PAUSED, recentUploads, uploadProblem, UPLOAD_LIMITS } from './limits.js';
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
/** How long put() may reuse the list uploadProblem() just made (same request). */
const LIST_REUSE_MS = 30_000;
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
  /** Upload times of photos each student removed recently, still counted toward the hourly limit. */
  #removedUploads = new Map<number, Date[]>();
  #inFlight = new Map<number, number>();
  /** Each student's photos from their last list, reused by put() right after uploadProblem(). */
  #listed = new Map<number, { at: number; blobs: { url: string; pathname: string; uploadedAt: Date }[] }>();

  constructor(db: () => Promise<Db>, blob: BlobClient = vercelBlob) {
    this.#db = db;
    this.#blob = blob;
  }

  async uploadProblem(uploaderId: number, _bytes: number, now = new Date()): Promise<string | null> {
    // Checked first: it's one database query and no Blob operation.
    if (await this.overBudget(now)) return PHOTOS_PAUSED;
    const cached = this.#listed.get(uploaderId);
    const listed = cached && now.getTime() - cached.at < LIST_REUSE_MS ? cached.blobs : await this.#theirPhotos(uploaderId);
    const onListings = await this.#onAnyListing(listed.map((b) => b.url));
    // Their unsaved photos past the expiry were abandoned: delete them now,
    // while we have the list, instead of scanning the whole store on a schedule.
    const expired = listed
      .filter((b) => !onListings.has(b.url) && now.getTime() - new Date(b.uploadedAt).getTime() > UPLOAD_LIMITS.unattachedTtlMs)
      .map((b) => b.url);
    if (expired.length > 0) await this.#blob.del(withThumbnails(expired));
    const theirs = listed.filter((b) => !expired.includes(b.url));
    this.#listed.set(uploaderId, { at: now.getTime(), blobs: theirs });
    const stored = theirs.map((b) => ({
      uploaderId,
      listingId: onListings.has(b.url) ? 0 : null,
      createdAt: new Date(b.uploadedAt),
    }));
    const uploadTimes = recentUploads(
      [...stored.map((p) => p.createdAt), ...(this.#removedUploads.get(uploaderId) ?? [])],
      now,
    );
    const problem = uploadProblem({ uploadTimes, photos: stored }, now);
    if (problem) return problem;
    return stored.length >= UPLOAD_LIMITS.totalMax ? STUDENT_SPACE_FULL : null;
  }

  /** Whether the site-wide photo budget for the free plan is used up (PHOTO_BUDGET). */
  async overBudget(now = new Date()): Promise<boolean> {
    const [row] = await (await this.#db()).query<{ recent: number | string; stored: number | string }>(
      `select count(*) filter (where l.created_at > $1::timestamptz - interval '30 days') as recent,
              count(*) as stored
         from listing_photos p join listings l on l.id = p.listing_id`,
      [now],
    );
    return Number(row.recent) >= PHOTO_BUDGET.per30Days || Number(row.stored) >= PHOTO_BUDGET.storedMax;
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
    if (thumbnail && thumbnail.contentType === photo.contentType) {
      try {
        await this.#putBlob(THUMB_PREFIX + name, thumbnail);
      } catch {
        // The photo is saved; a missing thumbnail only costs some transfer.
      }
    }
    // The next upload lists again (this one isn't in the cached list).
    this.#listed.delete(uploaderId);
    return { ok: true, url };
  }

  async canAttach(url: string, userId: number, listingId: number | null): Promise<boolean> {
    if (uploaderOf(url) !== userId) return false;
    if (await this.#onOtherListing(url, listingId)) return false;
    // It has to be a photo that's really in this store (not just a well-formed URL).
    try {
      await this.#blob.head(url);
      return true;
    } catch {
      return false;
    }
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
    let uploadedAt: Date;
    try {
      uploadedAt = new Date((await this.#blob.head(url)).uploadedAt);
    } catch {
      return false;
    }
    await this.#blob.del(withThumbnails([url]));
    this.#listed.delete(userId);
    this.#removedUploads.set(userId, [...recentUploads(this.#removedUploads.get(userId) ?? [], new Date()), uploadedAt]);
    return true;
  }

  async delete(url: string): Promise<void> {
    const uploader = uploaderOf(url);
    if (uploader === null) return;
    await this.#blob.del(withThumbnails([url]));
    this.#listed.delete(uploader);
  }

  async deleteAllByUploader(userId: number): Promise<number> {
    const urls = (await this.#theirPhotos(userId)).map((b) => b.url);
    if (urls.length > 0) await this.#blob.del(withThumbnails(urls));
    this.#removedUploads.delete(userId);
    this.#listed.delete(userId);
    return urls.length;
  }

  /**
   * Deletes every expired unsaved photo in the store. Lists the whole store,
   * so it isn't run on a schedule (uploads clean up each student's own);
   * for occasional manual use.
   */
  async deleteExpiredUnattached(now = new Date()): Promise<number> {
    const all = await this.#listAll(PREFIX);
    const old = all.filter((b) => now.getTime() - new Date(b.uploadedAt).getTime() > UPLOAD_LIMITS.unattachedTtlMs);
    const used = await this.#onAnyListing(old.map((b) => b.url));
    const expired = old.filter((b) => !used.has(b.url)).map((b) => b.url);
    if (expired.length > 0) await this.#blob.del(withThumbnails(expired));
    return expired.length;
  }

  #putBlob(pathname: string, photo: StoredPhoto) {
    return this.#blob.put(pathname, new Blob([photo.bytes], { type: photo.contentType }), {
      access: 'public',
      contentType: photo.contentType,
      addRandomSuffix: false,
      cacheControlMaxAge: CACHE_SECONDS,
    });
  }

  async #theirPhotos(userId: number) {
    return this.#listAll(`${PREFIX}${userId}/`);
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
