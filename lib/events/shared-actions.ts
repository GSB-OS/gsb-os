'use server';
// The "Share events" form on /events/shared. Admins only, checked here and
// not just on the page.

import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { parseSharedEvents, saveSharedEvents } from './shared-events.ts';

export type ShareState = { errors?: string[]; saved?: { added: number; updated: number }; json?: string };

const MAX_BYTES = 500_000;

export async function shareEventsAction(_prev: ShareState, form: FormData): Promise<ShareState> {
  const user = await currentUser();
  if (user?.role !== 'admin') return { errors: ['Only admins can share events for now.'] };
  const json = form.get('json');
  if (typeof json !== 'string' || !json.trim()) return { errors: ['Paste the list of events first.'] };
  if (json.length > MAX_BYTES) return { errors: ['That list is too long. Share it in smaller parts.'], json };
  const parsed = parseSharedEvents(json);
  if (!parsed.ok) return { errors: parsed.errors, json };
  try {
    const saved = await saveSharedEvents(await getDb(), parsed.events, { now: new Date() });
    revalidatePath('/events');
    return { saved };
  } catch (e) {
    // Code and message only: never the database detail (SA-26).
    console.error('Sharing events failed:', (e as { code?: string }).code, (e as Error).message);
    return { errors: ["We couldn't save the events. Nothing was saved. Try again in a minute."], json };
  }
}
