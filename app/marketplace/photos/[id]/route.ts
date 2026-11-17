// GET /marketplace/photos/[id]: a photo from the in-memory placeholder store.
// DELETE /marketplace/photos/[id]: the uploader takes back a photo they
// picked but haven't saved on a listing (Remove in the form), which frees
// their unattached-photo limit.
// TEMPORARY: once photos are in Vercel Blob, pages use the Blob URL directly,
// GET is deleted, and DELETE calls Blob's del() under the same rules.

import { currentUser } from '@/lib/marketplace/foundation.ts';
import { isSameOrigin } from '@/lib/marketplace/http.ts';
import { getPhotoStore, PHOTO_PATH } from '@/lib/marketplace/photos.ts';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response(null, { status: 401 });

  const photo = getPhotoStore().get((await params).id);
  if (!photo) return new Response(null, { status: 404 });

  return new Response(photo.bytes, {
    headers: {
      'Content-Type': photo.contentType,
      'Content-Length': String(photo.bytes.byteLength),
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const removed = await getPhotoStore().deleteUnattached(PHOTO_PATH + (await params).id, user.id);
  return new Response(null, { status: removed ? 204 : 404 });
}
