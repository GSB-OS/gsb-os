// GET /api/cron/import-events: the daily Events import (lib/events/import/).
// Vercel Cron calls it at 13:00 UTC (vercel.json) with
// "Authorization: Bearer <CRON_SECRET>". Anyone else gets 401.
// Returns the per-source summary as JSON; never a stack trace.
// Before importing, it also deletes sign-up and leave log rows older than a
// day (lib/events/limits.ts, pruneActionLog).

import { timingSafeEqual } from 'node:crypto';
import { getDb } from '@/lib/events/foundation.ts';
import { runImport } from '@/lib/events/import/run.ts';
import { pruneActionLog } from '@/lib/events/limits.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// gsb.stanford.edu asks for 10 seconds between requests, so a run takes a
// minute or two.
export const maxDuration = 300;

function authorized(header: string | null, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('CRON_SECRET is not set, so the events import cannot run.');
    return Response.json({ error: 'The import is not set up on this deployment.' }, { status: 503 });
  }
  if (!authorized(request.headers.get('authorization'), secret)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const db = await getDb();
    // Daily cleanup first: sign-up and leave log rows older than a day (SA-33).
    // A failure here is logged and never stops the import.
    try {
      console.log(`Deleted ${await pruneActionLog(db, { now: new Date() })} old sign-up and leave log rows.`);
    } catch (e) {
      console.error('Cleaning up the sign-up and leave log failed:', e);
    }
    // 200 even if one source failed: the others were saved, and the summary
    // says which one failed and why.
    return Response.json(await runImport(db));
  } catch (e) {
    console.error('The events import failed:', e);
    return Response.json({ error: 'The import failed. See the function logs.' }, { status: 500 });
  }
}
