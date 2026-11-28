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
// The same rules as the placeholder apply (photos.ts): a listing can only use
// photos its seller uploaded that aren't on another listing, and only those
// can be deleted along with it.

import { del, head, list, put } from '@vercel/blob';
import { recentUploads, uploadProblem, UPLOAD_LIMITS } from './limits.js';
import type { Db } from './foundation.ts';
import type { PhotoStore, PutResult, StoredPhoto } from './photos.ts';

/** The parts of @vercel/blob this store uses (tests pass a fake). */
export type BlobClient = {
  put: (pathname: string, body: Blob, options: { access: 'public'; contentType: string; addRandomSuffix: boolean }) => Promise<{ url: string }>;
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

  constructor(db: () => Promise<Db>, blob: BlobClient = vercelBlob) {
    this.#db = db;
    this.#blob = blob;
  }

  async uploadProblem(uploaderId: number, _bytes: number, now = new Date()): Promise<string | null> {
    const theirs = await this.#theirPhotos(uploaderId);
    const onListings = await this.#onAnyListing(theirs.map((b) => b.url));
    const stored = theirs.map((b) => ({
      uploaderId,
      listingId: onListings.has(b.url) ? 0 : null,
      createdAt: new Date(b.uploadedAt),
    }));
    const uploadTimes = recentUploads(
      [...stored.map((p) => p.createdAt), ...(this.#removedUploads.get(uploaderId) ?? [])],
      now,
    );
    // Unattached photos older than the expiry are deleted by the cleanup; don't count them.
    const live = stored.filter((p) => p.listingId !== null || now.getTime() - p.createdAt.getTime() <= UPLOAD_LIMITS.unattachedTtlMs);
    const problem = uploadProblem({ uploadTimes, photos: live }, now);
    if (problem) return problem;
    return stored.length >= UPLOAD_LIMITS.totalMax ? STUDENT_SPACE_FULL : null;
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

  async put(photo: StoredPhoto, uploaderId: number, now = new Date()): Promise<PutResult> {
    const problem = await this.uploadProblem(uploaderId, photo.bytes.byteLength, now);
    if (problem) return { ok: false, error: problem };
    const ext = EXTENSIONS[photo.contentType];
    if (!ext) return { ok: false, error: "That photo isn't a JPG, PNG, WebP or HEIC file. Pick a different one." };
    const { url } = await this.#blob.put(`${PREFIX}${uploaderId}/${crypto.randomUUID()}.${ext}`, new Blob([photo.bytes], { type: photo.contentType }), {
      access: 'public',
      contentType: photo.contentType,
      addRandomSuffix: false,
    });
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
    await this.#blob.del(url);
    this.#removedUploads.set(userId, [...recentUploads(this.#removedUploads.get(userId) ?? [], new Date()), uploadedAt]);
    return true;
  }

  async delete(url: string): Promise<void> {
    if (uploaderOf(url) === null) return;
    await this.#blob.del(url);
  }

  async deleteAllByUploader(userId: number): Promise<number> {
    const urls = (await this.#theirPhotos(userId)).map((b) => b.url);
    if (urls.length > 0) await this.#blob.del(urls);
    this.#removedUploads.delete(userId);
    return urls.length;
  }

  /** Deletes photos picked in a form but never saved on a listing, once they're older than the expiry (cleanup.ts). */
  async deleteExpiredUnattached(now = new Date()): Promise<number> {
    const all = await this.#listAll(PREFIX);
    const old = all.filter((b) => now.getTime() - new Date(b.uploadedAt).getTime() > UPLOAD_LIMITS.unattachedTtlMs);
    const used = await this.#onAnyListing(old.map((b) => b.url));
    const expired = old.filter((b) => !used.has(b.url)).map((b) => b.url);
    if (expired.length > 0) await this.#blob.del(expired);
    return expired.length;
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
