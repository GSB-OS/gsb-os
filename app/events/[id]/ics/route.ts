// GET /events/[id]/ics: the event as an .ics file ("Add to calendar").
// Signed-in students only, like every Events page. Plain-text errors, never
// a stack trace.

import type { NextRequest } from 'next/server';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { getEventDetail } from '@/lib/events/queries.ts';
import { parseEventId, REFUSALS } from '@/lib/events/mutations.ts';
import { eventToIcs, icsFileName } from '@/lib/events/ics.js';

export const dynamic = 'force-dynamic';

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = parseEventId((await params).id);
  if (id === null) return text(REFUSALS.not_found, 404);
  try {
    const user = await currentUser();
    if (!user) return text('Sign in to add events to your calendar.', 401);
    const now = new Date();
    const event = await getEventDetail(await getDb(), id, user, { now });
    if (!event) return text(REFUSALS.not_found, 404);
    const url = new URL(`/events/${id}`, request.nextUrl.origin).toString();
    return new Response(eventToIcs(event, { url, now }), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${icsFileName(event.title)}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    console.error(`Building /events/${id}/ics failed:`, e);
    return text("We couldn't create the calendar file. Try again in a minute.", 500);
  }
}
