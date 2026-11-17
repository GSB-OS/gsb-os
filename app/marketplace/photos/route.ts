// POST /marketplace/photos: upload one listing photo, get back its URL.
//
// The create form uploads each photo here as soon as it's picked, then
// submits only the URLs. That keeps the form submission small and matches how
// Vercel Blob client uploads will work once the Blob store exists (the browser
// uploads, the server saves URLs). Until then photos are kept in memory
// (lib/marketplace/store.ts).

import { currentUser } from '@/lib/marketplace/foundation.ts';
import { getPhotoStore } from '@/lib/marketplace/store.ts';
import { LIMITS, validatePhotos } from '@/lib/marketplace/validation.js';

const UPLOAD_FAILED = "That photo didn't upload. Try again or pick a smaller file.";

export async function POST(request: Request) {
  if (!(await currentUser())) {
    return Response.json({ error: 'Sign in to add photos.' }, { status: 401 });
  }

  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > LIMITS.photoMaxBytes + 64 * 1024) {
    return Response.json({ error: 'That photo is larger than 5 MB. Pick a smaller one.' }, { status: 413 });
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('photo');
  } catch {
    return Response.json({ error: UPLOAD_FAILED }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: UPLOAD_FAILED }, { status: 400 });
  }

  const problem = validatePhotos([{ type: file.type, size: file.size }]);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  try {
    const url = await getPhotoStore().put({
      contentType: file.type.toLowerCase(),
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return Response.json({ url });
  } catch (e) {
    console.error('Marketplace photo upload failed:', e);
    return Response.json({ error: UPLOAD_FAILED }, { status: 500 });
  }
}
