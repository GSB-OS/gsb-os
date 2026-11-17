// GET /marketplace/photos/[id]: a photo from the in-memory placeholder store.
// TEMPORARY: once photos are in Vercel Blob, pages use the Blob URL directly
// and this route is deleted.

import { currentUser } from '@/lib/marketplace/foundation.ts';
import { getPhotoStore } from '@/lib/marketplace/photos.ts';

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
