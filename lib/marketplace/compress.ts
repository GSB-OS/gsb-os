// Shrinks a listing photo in the browser before it's uploaded, so photo
// storage stays small as the whole class uses Marketplace (see
// docs/modules/marketplace.md, "Photo storage"). A typical 3-5 MB phone photo
// becomes about 150-400 KB.
//
// Re-encoding also drops the photo's metadata (EXIF), including the GPS
// location phones record, which could otherwise reveal where a student lives.
//
// If the browser can't read a file (for example HEIC outside Safari), the
// original is uploaded unchanged and the server's 5 MB limit still applies.

/**
 * The longest side of an uploaded photo, in pixels. Sharp on a phone and on
 * a laptop's listing page, and about 60-150 KB as WebP, so the free plan's
 * 1 GB holds about 5,000 photos (PHOTO_BUDGET.storedMax).
 */
export const PHOTO_MAX_EDGE = 1024;
/** WebP or JPEG quality, 0 to 1. */
export const PHOTO_QUALITY = 0.75;
/** The longest side of a grid thumbnail: sharp enough at card size, about 15-25 KB. */
export const THUMB_MAX_EDGE = 480;
/** Thumbnail quality, a little lower since it's shown small. */
export const THUMB_QUALITY = 0.7;

/**
 * The size to draw a photo at: the same shape, with the longer side at most
 * `maxEdge`. Never enlarged.
 */
export function fitWithin(width: number, height: number, maxEdge = PHOTO_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The file name for a shrunk photo: the original name with the new extension
 * ("IMG_0042.HEIC" becomes "IMG_0042.webp").
 */
export function renamed(name: string, type: string): string {
  const ext = type === 'image/webp' ? 'webp' : 'jpg';
  const base = name.replace(/\.[^.]*$/, '') || 'photo';
  return `${base}.${ext}`;
}

/**
 * The photo to upload: shrunk and re-encoded as WebP (or JPEG where the
 * browser can't write WebP). Returns the original only if the browser can't
 * read or re-encode it.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  return (await reencode(file, PHOTO_MAX_EDGE, PHOTO_QUALITY)) ?? file;
}

/**
 * The grid's small copy of an already-shrunk photo, in the same format (the
 * server only keeps a thumbnail of the same type as its photo). Null if the
 * browser can't make one; the grid then shows the photo itself.
 */
export async function makeThumbnail(photo: File): Promise<File | null> {
  const thumb = await reencode(photo, THUMB_MAX_EDGE, THUMB_QUALITY);
  return thumb && thumb.type === photo.type ? thumb : null;
}

async function reencode(file: File, maxEdge: number, quality: number): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return null;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    // Older Safari can't write WebP and silently returns a PNG; use JPEG there.
    let blob = await encode(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg', quality);
    // Kept even when it isn't smaller, so the location data is always gone.
    if (!blob) return null;
    return new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: file.lastModified });
  } catch {
    return null;
  }
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}
