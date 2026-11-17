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

import { isExpired, recentUploads, uploadProblem, type PhotoRecord } from './limits.js';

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
  /**
   * Puts photos on a listing, all or nothing: every photo is checked again
   * with canAttach and claimed in one step, so two submissions racing for
   * the same photo can't both get it. False (and nothing claimed) if any
   * photo can't be attached. In Postgres, listing_photos.blob_url being
   * unique does the same inside the listing's transaction.
   */
  attach(urls: readonly string[], listingId: number, userId: number): Promise<boolean>;
  /** Whether a photo is on this listing (deleting a listing only deletes its own photos). */
  isOnListing(url: string, listingId: number): boolean;
  /**
   * The uploader takes back a photo they picked but haven't saved on a
   * listing (Remove in the form). False if it isn't theirs or is on a listing.
   */
  deleteUnattached(url: string, userId: number): Promise<boolean>;
  /** Deletes a photo. Unknown URLs are ignored. */
  delete(url: string): Promise<void>;
  /** Deletes every photo a student uploaded, on a listing or not (account deletion). */
  deleteAllByUploader(userId: number): Promise<number>;
}

export const PHOTO_PATH = '/marketplace/photos/';

/**
 * True while photos are kept in memory (until the Vercel Blob store exists).
 * The grid says so, because photos are lost when the server restarts while
 * the listings themselves are saved in Postgres.
 */
export const PHOTOS_ARE_PLACEHOLDER = true;

/**
 * Only the photo URLs that can still be shown. With the in-memory store, a
 * restart loses the files but not the listing_photos rows, so pages skip
 * those instead of showing a broken image. With Blob, every URL is kept.
 */
export function availablePhotos(urls: readonly string[]): string[] {
  const store = getPhotoStore();
  return urls.filter((url) => store.get(url.startsWith(PHOTO_PATH) ? url.slice(PHOTO_PATH.length) : '') !== null);
}

type MemoryPhoto = StoredPhoto & PhotoRecord;

/** The most bytes the in-memory placeholder keeps in all (Blob has no such limit). */
const MEMORY_MAX_BYTES = 200 * 1024 * 1024;
/**
 * The most one student can keep in memory, well below the shared cap, so one
 * student can't use up everyone's share (60 photos × 5 MB would be 300 MB;
 * security audit SA-31). Placeholder only: with Blob, the 60-photo limit is
 * enough.
 */
export const MEMORY_MAX_BYTES_PER_STUDENT = 25 * 1024 * 1024;
/** Uploads one student can have in progress at once (SA-31): each holds a body in memory. */
export const UPLOADS_IN_FLIGHT_MAX = 2;

const STUDENT_SPACE_FULL = 'Your photos are using all the space this preview allows. Delete a listing or remove a photo, then try again.';
const SHARED_SPACE_FULL = "We can't take more photos right now. Try again later.";
const TOO_MANY_AT_ONCE = 'Wait for your other photos to finish uploading, then try again.';

export class MemoryPhotoStore implements PhotoStore {
  #photos = new Map<string, MemoryPhoto>();
  #bytes = 0;
  /** When each student uploaded, kept for an hour even if the photo is deleted, so deleting doesn't reset the rate limit. */
  #uploadTimes = new Map<number, Date[]>();
  /** Uploads each student has in progress (beginUpload). */
  #inFlight = new Map<number, number>();

  /**
   * Why this student can't upload a photo of about `bytes` right now, or null.
   * Cheap: the upload route calls it before reading the body (SA-31), and
   * put() checks everything again with the real size.
   */
  uploadProblem(uploaderId: number, bytes: number, now = new Date()): string | null {
    this.#deleteExpired(now);
    const uploadTimes = recentUploads(this.#uploadTimes.get(uploaderId) ?? [], now);
    const theirs = [...this.#photos.values()].filter((p) => p.uploaderId === uploaderId);
    const problem = uploadProblem({ uploadTimes, photos: theirs }, now);
    if (problem) return problem;
    const theirBytes = theirs.reduce((sum, p) => sum + p.bytes.byteLength, 0);
    if (theirBytes + bytes > MEMORY_MAX_BYTES_PER_STUDENT) return STUDENT_SPACE_FULL;
    if (this.#bytes + bytes > MEMORY_MAX_BYTES) return SHARED_SPACE_FULL;
    return null;
  }

  /**
   * Starts one upload for this student: a function to call when it's done, or
   * an error if they already have UPLOADS_IN_FLIGHT_MAX in progress.
   */
  beginUpload(uploaderId: number): { ok: true; done: () => void } | { ok: false; error: string } {
    const current = this.#inFlight.get(uploaderId) ?? 0;
    if (current >= UPLOADS_IN_FLIGHT_MAX) return { ok: false, error: TOO_MANY_AT_ONCE };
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
    const problem = this.uploadProblem(uploaderId, photo.bytes.byteLength, now);
    if (problem) return { ok: false, error: problem };
    const uploadTimes = recentUploads(this.#uploadTimes.get(uploaderId) ?? [], now);

    const id = crypto.randomUUID();
    this.#photos.set(id, { contentType: photo.contentType, bytes: photo.bytes, uploaderId, listingId: null, createdAt: now });
    this.#bytes += photo.bytes.byteLength;
    this.#uploadTimes.set(uploaderId, [...uploadTimes, now]);
    return { ok: true, url: PHOTO_PATH + id };
  }

  canAttach(url: string, userId: number, listingId: number | null): boolean {
    const photo = this.#find(url);
    return !!photo && photo.uploaderId === userId && (photo.listingId === null || photo.listingId === listingId);
  }

  async attach(urls: readonly string[], listingId: number, userId: number): Promise<boolean> {
    // No await between the check and the claim, so nothing can run in between.
    if (!urls.every((url) => this.canAttach(url, userId, listingId))) return false;
    for (const url of urls) this.#find(url)!.listingId = listingId;
    return true;
  }

  isOnListing(url: string, listingId: number): boolean {
    return this.#find(url)?.listingId === listingId;
  }

  async deleteUnattached(url: string, userId: number): Promise<boolean> {
    const photo = this.#find(url);
    if (!photo || photo.uploaderId !== userId || photo.listingId !== null) return false;
    await this.delete(url);
    return true;
  }

  async delete(url: string): Promise<void> {
    const id = idOf(url);
    const photo = id ? this.#photos.get(id) : undefined;
    if (!id || !photo) return;
    this.#photos.delete(id);
    this.#bytes -= photo.bytes.byteLength;
  }

  async deleteAllByUploader(userId: number): Promise<number> {
    let count = 0;
    for (const [id, photo] of this.#photos) {
      if (photo.uploaderId !== userId) continue;
      this.#photos.delete(id);
      this.#bytes -= photo.bytes.byteLength;
      count++;
    }
    this.#uploadTimes.delete(userId);
    return count;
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
