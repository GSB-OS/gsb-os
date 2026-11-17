'use server';
// Server actions for the Rideshare pages. Each one reads the viewer from the
// foundation adapter (never from the form), calls lib/rideshare/store.ts, and
// either redirects with a notice code or returns field errors to the form.
// Database failures become a friendly message, never a stack trace.

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { currentUser, getDb } from './foundation.ts';
import { closeRide, createRide, joinRide, leaveRide, parseRideId, REFUSALS, saveFlight, type FieldErrors, type RideCard } from './store.ts';
import type { TripInput } from './validation.js';

export type RideFormState = {
  message?: string;
  errors?: FieldErrors;
  values?: Record<string, string>;
  /** Similar open rides found on submit ("Join one instead?"); nothing was saved. */
  similar?: RideCard[];
};

export type FlightFormState = {
  message?: string;
  errors?: Partial<Record<'flightNumber' | 'flightDate' | 'terminal', string>>;
  values?: Record<string, string>;
};

const FIELDS = ['destination', 'originArea', 'departAt', 'flexMinutes', 'maxPeople', 'transport', 'estTotalFare', 'notes', 'airport', 'direction'] as const;

function formInput(formData: FormData): TripInput {
  const out: Record<string, string | undefined> = {};
  for (const name of FIELDS) {
    const v = formData.get(name);
    out[name] = typeof v === 'string' ? v : undefined;
  }
  return out;
}

/** What the student typed, so a failed submit doesn't empty the form. */
function echo(input: TripInput): Record<string, string> {
  return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

function refresh(id?: number) {
  revalidatePath('/rideshare');
  revalidatePath('/rideshare/mine');
  if (id) revalidatePath(`/rideshare/${id}`);
}

/** The "Post a ride" form (used with useActionState). */
export async function createRideAction(_prev: RideFormState, formData: FormData): Promise<RideFormState> {
  const input = formInput(formData);
  const postAnyway = formData.get('postAnyway') === '1';
  let id: number;
  try {
    const result = await createRide(await getDb(), await currentUser(), input, { now: new Date(), postAnyway });
    if (!result.ok) {
      if ('errors' in result) return { errors: result.errors, values: echo(input) };
      if ('similar' in result) return { similar: result.similar, values: echo(input) };
      if ('limit' in result) return { message: result.limit, values: echo(input) };
      return { message: REFUSALS[result.refusal], values: echo(input) };
    }
    id = result.id;
  } catch (e) {
    console.error('Posting a ride failed:', e);
    return { message: "We couldn't post your ride. Try again in a minute.", values: echo(input) };
  }
  refresh(id);
  redirect(`/rideshare/${id}?notice=posted`);
}

async function rideAction(
  formData: FormData,
  run: (id: number) => Promise<{ ok: true } | { ok: false; reason: string } | { ok: false; limit: string }>,
  { done, failed, label }: { done: string; failed: string; label: string },
): Promise<void> {
  const id = parseRideId(formData.get('rideId'));
  if (id === null) redirect('/rideshare');
  let notice: string;
  try {
    const result = await run(id);
    notice = result.ok ? done : 'limit' in result ? 'join_limit' : result.reason;
  } catch (e) {
    console.error(`${label} failed:`, e);
    notice = failed;
  }
  refresh(id);
  redirect(`/rideshare/${id}?notice=${notice}`);
}

/** "Join ride". */
export async function joinRideAction(formData: FormData): Promise<void> {
  const [db, viewer] = [await getDb(), await currentUser()];
  return rideAction(formData, (id) => joinRide(db, viewer, id, { now: new Date() }), { done: 'joined', failed: 'join_failed', label: 'Joining a ride' });
}

/** "Leave ride", after confirming on the page. */
export async function leaveRideAction(formData: FormData): Promise<void> {
  const [db, viewer] = [await getDb(), await currentUser()];
  return rideAction(formData, (id) => leaveRide(db, viewer, id, { now: new Date() }), { done: 'left', failed: 'leave_failed', label: 'Leaving a ride' });
}

/** "Close ride", after confirming on the page. */
export async function closeRideAction(formData: FormData): Promise<void> {
  const [db, viewer] = [await getDb(), await currentUser()];
  return rideAction(formData, (id) => closeRide(db, viewer, id, { now: new Date() }), { done: 'closed', failed: 'close_failed', label: 'Closing a ride' });
}

/** "Save flight" on an airport ride (used with useActionState). Empty fields remove it. */
export async function saveFlightAction(_prev: FlightFormState, formData: FormData): Promise<FlightFormState> {
  const id = parseRideId(formData.get('rideId'));
  const get = (n: string) => {
    const v = formData.get(n);
    return typeof v === 'string' ? v : '';
  };
  const values = { flightNumber: get('flightNumber'), flightDate: get('flightDate'), terminal: get('terminal') };
  if (id === null) return { message: REFUSALS.not_found, values };
  let notice: string;
  try {
    const result = await saveFlight(await getDb(), await currentUser(), id, values, { now: new Date() });
    if (!result.ok) {
      if ('errors' in result) return { errors: result.errors, values };
      return { message: REFUSALS[result.reason], values };
    }
    notice = result.removed ? 'flight_removed' : 'flight_saved';
  } catch (e) {
    console.error('Saving a flight failed:', e);
    return { message: "We couldn't save your flight. Try again in a minute.", values };
  }
  refresh(id);
  redirect(`/rideshare/${id}?notice=${notice}#your-flight`);
}
