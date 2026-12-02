// POST /api/events/share: saves a JSON list of shared events (CareerHub, MBA
// blasts), like the admin page /events/shared, for scripts and for loading a
// list before anyone on the site is an admin. It needs
// "Authorization: Bearer <EVENTS_SHARE_SECRET>"; anyone else gets 401.
// Without the secret set, it's off (503).
//
// Same rules as the page (lib/events/shared-events.ts): the whole list is
// checked first, nothing is saved if anything is wrong, and saving again
// updates instead of duplicating. The response never includes a stack trace.

import { timingSafeEqual } from 'node:crypto';
import { getDb } from '@/lib/events/foundation.ts';
import { parseSharedEvents, saveSharedEvents } from '@/lib/events/shared-events.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 500_000;

function authorized(header: string | null, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  const secret = process.env.EVENTS_SHARE_SECRET;
  if (!secret) return Response.json({ error: 'Sharing events by API is not set up on this deployment.' }, { status: 503 });
  if (!authorized(request.headers.get('authorization'), secret)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await request.text();
  if (body.length > MAX_BYTES) return Response.json({ error: 'That list is too long. Send it in smaller parts.' }, { status: 413 });
  const parsed = parseSharedEvents(body);
  if (!parsed.ok) return Response.json({ error: 'Nothing was saved.', problems: parsed.errors }, { status: 400 });
  try {
    return Response.json(await saveSharedEvents(await getDb(), parsed.events, { now: new Date() }));
  } catch (e) {
    console.error('Sharing events failed:', (e as { code?: string }).code, (e as Error).message);
    return Response.json({ error: 'Nothing was saved. See the function logs.' }, { status: 500 });
  }
}
