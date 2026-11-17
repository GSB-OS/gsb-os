// Sample follows and announcements for dev and preview databases, so the feed
// and the home dashboard aren't empty in a demo. Needs the seeded users and
// groups (lib/db/seed.ts). Called from scripts/db-seed.ts.
//
// It's safe to run again. Follows are added if missing, and the seed
// announcements (matched by group and title) are replaced with fresh ones
// dated from `now`. Announcements anyone posted in the app are left alone.

import { seedGroupIds, seedUserIds, type Db } from './foundation.ts';

type UserKey = keyof Awaited<ReturnType<typeof seedUserIds>>;
type GroupKey = keyof Awaited<ReturnType<typeof seedGroupIds>>;

const HOUR = 60 * 60 * 1000;

/** Who follows what. The test student follows two of the three groups, so "All groups" shows more. */
export const SEED_FOLLOWS: readonly [UserKey, GroupKey][] = [
  ['student', 'clubA'],
  ['student', 'clubB'],
  ['leader', 'clubA'],
  ['s2', 'clubA'],
  ['s2', 'clubC'],
  ['s3', 'clubB'],
  ['s4', 'clubC'],
];

type SeedAnnouncement = {
  group: GroupKey;
  author: UserKey;
  title: string;
  body: string;
  pinned: boolean;
  /** How long before the seed runs it was posted. */
  hoursAgo: number;
};

export const SEED_ANNOUNCEMENTS: readonly SeedAnnouncement[] = [
  {
    group: 'clubA', author: 'leader', pinned: true, hoursAgo: 50,
    title: 'Case interview workshop sign-ups are open',
    body: 'Our four-week case workshop starts next Tuesday. Each session pairs you with an MBA2 who interned in consulting.\n\nSign up on the Events page. Spots are limited to 24, and there is a waitlist.',
  },
  {
    group: 'clubA', author: 'leader', pinned: false, hoursAgo: 3,
    title: 'Coffee chats with MBA2s next week',
    body: 'MBA2s who spent the summer at consulting firms are holding open coffee chats Monday through Thursday at the Arbuckle cafe, 9:00–10:00 am. Drop in, no sign-up needed.',
  },
  {
    group: 'clubB', author: 'leader', pinned: false, hoursAgo: 26,
    title: 'Thursday tasting moves to the patio',
    body: "This week's tasting is on the Arbuckle patio instead of room 102. Same time, 6:00–8:00 pm. Bring a jacket.",
  },
  {
    group: 'clubB', author: 'admin', pinned: false, hoursAgo: 240,
    title: 'New leadership team for Winter 2027',
    body: 'Thanks to everyone who ran. The new leadership team takes over at the start of Winter 2027 and will post the quarter plan here.',
  },
  {
    group: 'clubC', author: 'admin', pinned: true, hoursAgo: 8,
    title: 'Gear swap on Saturday',
    body: 'Bring outdoor gear you no longer use and take what you need. Tents, boots, jackets and skis are all welcome. 10:00 am–noon by the GSB circle.',
  },
  {
    group: 'clubC', author: 'leader', pinned: false, hoursAgo: 1,
    title: 'Tahoe weekend in January',
    body: "We're planning a Tahoe weekend in late January. The event goes up on the Events page next week, with sign-ups so we can size the cabins. Carpools will go up on Rideshare.",
  },
];

/** Adds the seed follows and replaces the seed announcements. */
export async function seedAnnouncements(db: Db, { now = new Date() }: { now?: Date } = {}): Promise<void> {
  const users = await seedUserIds(db);
  const groups = await seedGroupIds(db);
  await db.transaction(async (tx) => {
    for (const [user, group] of SEED_FOLLOWS) {
      await tx.query('insert into group_followers (group_id, user_id) values ($1, $2) on conflict do nothing', [
        groups[group],
        users[user],
      ]);
    }
    for (const a of SEED_ANNOUNCEMENTS) {
      await tx.query('delete from announcements where group_id = $1 and title = $2', [groups[a.group], a.title]);
      const at = new Date(now.getTime() - a.hoursAgo * HOUR);
      await tx.query(
        `insert into announcements (group_id, author_id, title, body, pinned, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $6)`,
        [groups[a.group], users[a.author], a.title, a.body, a.pinned, at],
      );
    }
  });
}
