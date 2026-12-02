// POST /marketplace/photos: upload one listing photo, get back its URL.
// DELETE /marketplace/photos?url=...: the uploader takes back a photo they
// picked but haven't saved on a listing (Remove in the form).
//
// The listing form uploads each photo here as soon as it's picked, then
// submits only the URLs. That keeps the form submission small and matches how
// Vercel Blob client uploads will work once the Blob store exists.
//
// Cost and safety checks, in order:
// 1. Signed in, and the request came from this site.
// 2. The request says how big it is, and that's under the limit.
// 3. The student is under their upload limits (lib/marketplace/limits.js)
//    and has at most two uploads in progress. Checked before the body is
//    read, so a refused upload costs no memory (security audit SA-31).
// 4. The body is read with a hard byte cap, so a wrong Content-Length can't
//    make the server read more.
// 5. The file is a real JPG, PNG, WebP or HEIC (checked from its first bytes,
//    not the type the browser declares), at most 5 MB.
// 6. The limits are checked again with the real size when the photo is saved.
//
// Photos arrive already shrunk by the form (lib/marketplace/compress.ts).
// The form no longer sends a `thumb` (grid thumbnails cost a Blob operation
// each); one from a form opened before that change is still accepted and
// stored alongside the photo. A thumbnail that's too big or isn't the same
// kind of image as the photo is ignored.
// Each signed-in upload also triggers the hourly cleanup of photos from
// listings sold more than 15 days ago (lib/marketplace/cleanup.ts).

import { currentUser } from '@/lib/marketplace/foundation.ts';
import { isSameOrigin, logError } from '@/lib/marketplace/http.ts';
import { getPhotoStore, type PhotoStore } from '@/lib/marketplace/photos.ts';
import { cleanUpOldPhotosHourly } from '@/lib/marketplace/cleanup.ts';
import { LIMITS, sniffPhotoType } from '@/lib/marketplace/validation.js';

const UPLOAD_FAILED = "That photo didn't upload. Try again or pick a smaller file.";
const TOO_LARGE = 'That photo is larger than 5 MB. Pick a smaller one.';
const NOT_A_PHOTO = "That photo isn't a JPG, PNG, WebP or HEIC file. Pick a different one.";

/** The most a thumbnail may be (they're about 30 KB). */
const THUMB_MAX_BYTES = 256 * 1024;
/** One photo, its thumbnail, plus the multipart wrapping around them. */
const MAX_BODY_BYTES = LIMITS.photoMaxBytes + THUMB_MAX_BYTES + 64 * 1024;

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return fail('Sign in to add photos.', 401);
  if (!isSameOrigin(request)) return fail(UPLOAD_FAILED, 403);

  const declared = Number(request.headers.get('content-length'));
  if (!Number.isFinite(declared) || declared <= 0) return fail(UPLOAD_FAILED, 411);
  if (declared > MAX_BODY_BYTES) return fail(TOO_LARGE, 413);

  // Storage only grows here, so this is where old sold listings' photos are cleared (hourly).
  await cleanUpOldPhotosHourly();

  const photos = getPhotoStore();
  // The photo is a little smaller than the request (multipart wrapping).
  const problem = await photos.uploadProblem(user.id, Math.max(0, declared - (MAX_BODY_BYTES - LIMITS.photoMaxBytes)));
  if (problem) return fail(problem, 429);
  const upload = photos.beginUpload(user.id);
  if (!upload.ok) return fail(upload.error, 429);
  try {
    return await receive(request, photos, user.id);
  } finally {
    upload.done();
  }
}

/** Reads, checks and saves one photo. Only called once the student is under their limits. */
async function receive(request: Request, photos: PhotoStore, userId: number): Promise<Response> {
  const body = await readCapped(request, MAX_BODY_BYTES);
  if (body === 'too-large') return fail(TOO_LARGE, 413);
  if (body === null) return fail(UPLOAD_FAILED, 400);

  let file: FormDataEntryValue | null;
  let thumbFile: FormDataEntryValue | null;
  try {
    const form = await new Response(body, { headers: { 'content-type': request.headers.get('content-type') ?? '' } }).formData();
    file = form.get('photo');
    thumbFile = form.get('thumb');
  } catch {
    return fail(UPLOAD_FAILED, 400);
  }
  if (!(file instanceof File) || file.size === 0) return fail(UPLOAD_FAILED, 400);
  if (file.size > LIMITS.photoMaxBytes) return fail(TOO_LARGE, 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = sniffPhotoType(bytes);
  if (!contentType) return fail(NOT_A_PHOTO, 400);

  let thumbnail: { contentType: string; bytes: Uint8Array<ArrayBuffer> } | undefined;
  if (thumbFile instanceof File && thumbFile.size > 0 && thumbFile.size <= THUMB_MAX_BYTES) {
    const thumbBytes = new Uint8Array(await thumbFile.arrayBuffer());
    const thumbType = sniffPhotoType(thumbBytes);
    if (thumbType === contentType) thumbnail = { contentType: thumbType, bytes: thumbBytes };
  }

  try {
    const result = await photos.put({ contentType, bytes }, userId, undefined, thumbnail);
    return result.ok ? Response.json({ url: result.url }) : fail(result.error, 429);
  } catch (e) {
    logError('Marketplace photo upload failed', e);
    return fail(UPLOAD_FAILED, 500);
  }
}

/** The request body, stopping as soon as it passes `max` bytes. */
async function readCapped(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | 'too-large' | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        return 'too-large';
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function DELETE(request: Request) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const url = new URL(request.url).searchParams.get('url') ?? '';
  const removed = url ? await getPhotoStore().deleteUnattached(url, user.id) : false;
  return new Response(null, { status: removed ? 204 : 404 });
}
