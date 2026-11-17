// Sample rides for dev and preview databases, so the browse feed, a ride page
// and My rides have something on them in a demo or a user test. Dates are
// relative to the day the seed runs (Pacific). Run again to replace them.
//
// Made-up content only: the seed users from lib/db/seed-data.ts, general
// places, no real flights or addresses.

import { addDaysKey, pacificDateKey, parsePacificDateTimeLocal } from './time.js';
import { seedUserIds, type Db } from './foundation.ts';
import { closeRide, createRide, joinRide, saveFlight } from './store.ts';

type UserKey = keyof Awaited<ReturnType<typeof seedUserIds>>;

type SeedRide = {
  organizer: UserKey;
  day: number;
  time: string;
  form: Record<string, string>;
  riders: UserKey[];
  flights?: Partial<Record<UserKey, string>>;
  closed?: boolean;
};

export const SEED_RIDES: readonly SeedRide[] = [
  {
    organizer: 's2', day: 1, time: '06:30', riders: ['s3'], flights: { s3: 'UA 1234' },
    form: { destination: 'SFO', originArea: 'GSB campus', airport: 'SFO', direction: 'to_airport', flexMinutes: '15',
      maxPeople: '4', transport: 'rideshare', estTotalFare: '65', notes: 'Booking an Uber XL, so 2 bags each is fine.' },
  },
  {
    organizer: 's4', day: 1, time: '19:00', riders: ['s2', 's5', 'leader'],
    form: { destination: 'San Francisco', originArea: 'GSB campus', maxPeople: '4', transport: 'rideshare',
      estTotalFare: '48', notes: 'Dinner in the Mission, coming back around 11.' },
  },
  {
    organizer: 'leader', day: 3, time: '07:00', riders: ['s4'],
    form: { destination: 'Tahoe', originArea: 'Escondido Village', maxPeople: '5', transport: 'own_car', flexMinutes: '30',
      estTotalFare: '120', notes: 'Leaving early to beat traffic. Back Sunday evening. Room for skis.' },
  },
  {
    organizer: 's5', day: 4, time: '09:00', riders: ['s3'], closed: true,
    form: { destination: 'OAK', originArea: 'GSB campus', airport: 'OAK', direction: 'to_airport', maxPeople: '4' },
  },
  {
    organizer: 's3', day: 5, time: '22:45', riders: [],
    form: { destination: 'GSB campus', originArea: 'SFO', airport: 'SFO', direction: 'from_airport', flexMinutes: '60',
      maxPeople: '4', notes: 'Landing late. Waiting at the rideshare pickup.' },
  },
  {
    organizer: 'admin', day: 6, time: '14:15', riders: [],
    form: { destination: 'SJC', originArea: 'Escondido Village', airport: 'SJC', direction: 'to_airport', maxPeople: '3',
      estTotalFare: '40' },
  },
];

/** Replaces the seed users' rides with the sample ones. Returns how many were created. */
export async function seedRides(db: Db, { now = new Date() }: { now?: Date } = {}): Promise<number> {
  const ids = await seedUserIds(db);
  // Only the seed users' rides: anything a real student posted stays.
  await db.query('delete from trips where organizer_id = any($1)', [Object.values(ids)]);
  const as = (k: UserKey) => ({ id: ids[k], role: 'student' as const });
  let n = 0;
  for (const r of SEED_RIDES) {
    const departAt = `${addDaysKey(pacificDateKey(now), r.day)}T${r.time}`;
    if (!parsePacificDateTimeLocal(departAt)) throw new Error(`Bad seed time ${departAt}`);
    const created = await createRide(db, as(r.organizer), { ...r.form, departAt }, { now, postAnyway: true });
    if (!created.ok) throw new Error(`Seed ride failed: ${JSON.stringify(created)}`);
    for (const k of r.riders) await joinRide(db, as(k), created.id, { now });
    for (const [k, flight] of Object.entries(r.flights ?? {})) {
      await saveFlight(db, as(k as UserKey), created.id, { flightNumber: flight }, { now });
    }
    if (r.closed) await closeRide(db, as(r.organizer), created.id, { now });
    n++;
  }
  return n;
}
