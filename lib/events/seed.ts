// The five seed events and their sign-ups, from docs/modules/events-seed.md.
// Dates are relative to the day the seed runs (Pacific), so the list and the
// calendar never look empty in a demo. Run again to move them to this week.
//
// When the foundation's shared seed script exists, it calls seedEvents().
//
// Every seed event is saved as clearly labeled sample data: its title starts
// with "Sample: " and its description says so. The label is in the data, so
// it shows everywhere the event does (cards, calendar, event page, calendar
// exports, the home dashboard) and nobody mistakes a demo event for a real one.

import { addDays, pacificDate, pacificToUtc } from './calendar.js';
import { seedGroupIds, seedUserIds, type Db } from './foundation.ts';
import type { Category } from './validation.js';

type UserKey = keyof Awaited<ReturnType<typeof seedUserIds>>;
type GroupKey = keyof Awaited<ReturnType<typeof seedGroupIds>>;

type SeedEvent = {
  title: string;
  description: string;
  category: Category;
  group: GroupKey | null;
  organizer: UserKey;
  /** Days after the seed runs, and Pacific start/end as [hour, minute]. */
  day: number;
  start: [number, number];
  end: [number, number];
  location: string;
  capacity: number | null;
  status: 'scheduled' | 'cancelled';
  going: UserKey[];
  waitlist: UserKey[];
};

/** Starts the title of every seed event. */
export const SAMPLE_TITLE_PREFIX = 'Sample: ';
/** Starts the description of every seed event. */
export const SAMPLE_DESCRIPTION_NOTE = 'Sample event for trying out GSB OS. It isn\u2019t real.';

/** The title and description a seed event is saved with. */
export function sampleText(e: Pick<SeedEvent, 'title' | 'description'>): { title: string; description: string } {
  return { title: `${SAMPLE_TITLE_PREFIX}${e.title}`, description: `${SAMPLE_DESCRIPTION_NOTE} ${e.description}` };
}

// "s1" in the seed doc is the switcher's test student.
export const SEED_EVENTS: readonly SeedEvent[] = [
  {
    title: 'Finance core review session',
    description: 'Group review before the midterm. Bring your questions on problem sets 3–5.',
    category: 'academic', group: null, organizer: 'admin',
    day: 1, start: [18, 0], end: [20, 0],
    location: 'Knight Management Center, room 102', capacity: 40, status: 'scheduled',
    going: ['student', 's2', 's3'], waitlist: [],
  },
  {
    title: 'Pickup soccer',
    description: 'Casual 5-a-side. All levels welcome, bring water.',
    category: 'sports', group: 'clubA', organizer: 'leader',
    day: 2, start: [16, 0], end: [17, 30],
    location: 'Roble Field', capacity: 2, status: 'scheduled',
    going: ['student', 's2'], waitlist: ['s3', 's4'],
  },
  {
    title: 'Patio social',
    description: 'Drinks and snacks on the patio. Drop in any time.',
    category: 'social', group: 'clubB', organizer: 'leader',
    day: 4, start: [17, 0], end: [19, 0],
    location: 'Arbuckle patio', capacity: null, status: 'scheduled',
    going: ['student', 's2', 's3', 's4', 's5'], waitlist: [],
  },
  {
    title: 'Consulting case practice',
    description: 'Practice a market-sizing case with a partner. Cases provided.',
    category: 'career', group: 'clubA', organizer: 'leader',
    day: 5, start: [12, 0], end: [13, 0],
    location: 'Knight Management Center, room 210', capacity: 12, status: 'scheduled',
    going: ['s2'], waitlist: [],
  },
  {
    title: 'Wine country day trip',
    description: "Cancelled because of the weather forecast. We'll post a new date.",
    category: 'social', group: 'clubB', organizer: 'leader',
    day: 6, start: [10, 0], end: [17, 0],
    location: 'Meet at the GSB circle', capacity: 30, status: 'cancelled',
    going: ['student', 's4'], waitlist: [],
  },
];

/**
 * Replaces all GSB OS events and their sign-ups with the seed events
 * (imported events are left alone). Needs the seeded
 * users and groups. Sign-up times are a minute apart in the listed order, so
 * the waitlist order is fixed.
 */
export async function seedEvents(db: Db, { now = new Date() }: { now?: Date } = {}): Promise<void> {
  const users = await seedUserIds(db);
  const groups = await seedGroupIds(db);
  const today = pacificDate(now);
  const at = (day: number, [hour, minute]: [number, number]) =>
    pacificToUtc({ ...addDays(today, day), hour, minute });

  await db.transaction(async (tx) => {
    // The test leader leads both seeded groups (group_leaders, migration 004),
    // so they can host the seed events and create more under those groups.
    for (const group of new Set(SEED_EVENTS.map((e) => e.group).filter((g) => g !== null))) {
      await tx.query('insert into group_leaders (group_id, user_id) values ($1, $2) on conflict do nothing', [
        groups[group], users.leader,
      ]);
    }
    // Only events created in GSB OS: imported ones belong to the importer.
    await tx.query("delete from event_signups where event_id in (select id from events where source = 'gsb_os')");
    await tx.query("delete from events where source = 'gsb_os'");
    let signupAt = now.getTime() - 24 * 60 * 60 * 1000;
    for (const e of SEED_EVENTS) {
      const { title, description } = sampleText(e);
      const [{ id }] = await tx.query<{ id: number }>(
        `insert into events (title, description, category, group_id, created_by, location,
                             starts_at, ends_at, capacity, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [
          title, description, e.category, e.group ? groups[e.group] : null, users[e.organizer],
          e.location, at(e.day, e.start), at(e.day, e.end), e.capacity, e.status,
        ],
      );
      const signups = [
        ...e.going.map((u) => [u, 'going'] as const),
        ...e.waitlist.map((u) => [u, 'waitlist'] as const),
      ];
      for (const [user, status] of signups) {
        signupAt += 60 * 1000;
        await tx.query('insert into event_signups (event_id, user_id, status, created_at) values ($1, $2, $3, $4)', [
          id, users[user], status, new Date(signupAt),
        ]);
      }
    }
  });
}
