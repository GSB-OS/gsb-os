// Where listing photos are kept, and the rules that protect them.
//
// Every photo records who uploaded it and which listing it's on. A listing
// can only use photos its seller uploaded that aren't on another listing, so
// one student can never attach, or later delete, another student's photo.
// Uploads are limited per student (lib/marketplace/limits.js).
//
// TEMPORARY PLACEHOLDER: photos are kept in this process's memory until the
// Vercel Blob store exists. With Blob, the same rules apply: the uploader's
// id goes in the pathname (listings/<userId>/<uuid>), and the listing a photo
// is on comes from the listing_photos table (blob_url unique).

import { isExpired, uploadProblem, type PhotoRecord } from './limits.js';

export type StoredPhoto = { contentType: string; bytes: Uint8Array<ArrayBuffer> };

export type PutResult = { ok: true; url: string } | { ok: false; error: string };

export interface PhotoStore {
  /** Saves one photo for this student, unless they're over an upload limit. */
  put(photo: StoredPhoto, uploaderId: number, now?: Date): Promise<PutResult>;
  /**
   * Whether this student may put this photo on this listing (null for a new
   * listing): they uploaded it, and it isn't on a different listing.
   */
  canAttach(url: string, userId: number, listingId: number | null): boolean;
  /** Marks photos as being on a listing, after the listing is saved. */
  attach(urls: readonly string[], listingId: number): Promise<void>;
  /** Whether a photo is on this listing (deleting a listing only deletes its own photos). */
  isOnListing(url: string, listingId: number): boolean;
  /** Deletes a photo. Unknown URLs are ignored. */
  delete(url: string): Promise<void>;
}

export const PHOTO_PATH = '/marketplace/photos/';

type MemoryPhoto = StoredPhoto & PhotoRecord;

/** The most bytes the in-memory placeholder keeps in all (Blob has no such limit). */
const MEMORY_MAX_BYTES = 200 * 1024 * 1024;

export class MemoryPhotoStore implements PhotoStore {
  #photos = new Map<string, MemoryPhoto>();
  #bytes = 0;

  async put(photo: StoredPhoto, uploaderId: number, now = new Date()): Promise<PutResult> {
    this.#deleteExpired(now);
    const theirs = [...this.#photos.values()].filter((p) => p.uploaderId === uploaderId);
    const problem = uploadProblem(theirs, now);
    if (problem) return { ok: false, error: problem };
    if (this.#bytes + photo.bytes.byteLength > MEMORY_MAX_BYTES) {
      return { ok: false, error: "We can't take more photos right now. Try again later." };
    }

    const id = crypto.randomUUID();
    this.#photos.set(id, { contentType: photo.contentType, bytes: photo.bytes, uploaderId, listingId: null, createdAt: now });
    this.#bytes += photo.bytes.byteLength;
    return { ok: true, url: PHOTO_PATH + id };
  }

  canAttach(url: string, userId: number, listingId: number | null): boolean {
    const photo = this.#find(url);
    return !!photo && photo.uploaderId === userId && (photo.listingId === null || photo.listingId === listingId);
  }

  async attach(urls: readonly string[], listingId: number): Promise<void> {
    for (const url of urls) {
      const photo = this.#find(url);
      if (photo) photo.listingId = listingId;
    }
  }

  isOnListing(url: string, listingId: number): boolean {
    return this.#find(url)?.listingId === listingId;
  }

  async delete(url: string): Promise<void> {
    const id = idOf(url);
    const photo = id ? this.#photos.get(id) : undefined;
    if (!id || !photo) return;
    this.#photos.delete(id);
    this.#bytes -= photo.bytes.byteLength;
  }

  /** Placeholder only: the photo for GET /marketplace/photos/[id]. */
  get(id: string): StoredPhoto | null {
    const photo = this.#photos.get(id);
    return photo ? { contentType: photo.contentType, bytes: photo.bytes } : null;
  }

  #find(url: string): MemoryPhoto | undefined {
    const id = idOf(url);
    return id ? this.#photos.get(id) : undefined;
  }

  #deleteExpired(now: Date) {
    for (const [id, photo] of this.#photos) {
      if (isExpired(photo, now)) {
        this.#photos.delete(id);
        this.#bytes -= photo.bytes.byteLength;
      }
    }
  }
}

function idOf(url: string): string | null {
  return url.startsWith(PHOTO_PATH) ? url.slice(PHOTO_PATH.length) : null;
}

const g = globalThis as typeof globalThis & { __gsbMarketplacePhotos?: MemoryPhotoStore };

/** One instance per server process (kept across hot reloads in development). */
export function getPhotoStore(): MemoryPhotoStore {
  g.__gsbMarketplacePhotos ??= new MemoryPhotoStore();
  return g.__gsbMarketplacePhotos;
}
