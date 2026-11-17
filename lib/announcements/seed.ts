// Sample announcements for development and preview databases. Safe to run
// again: it replaces the announcements the seed leader and admin posted and
// leaves everyone else's alone. Made-up text; no real people or events.

import { seedGroupIds, seedUserIds, type Db } from './foundation.ts';

const HOUR = 60 * 60 * 1000;

export async function seedAnnouncements(db: Db, { now = new Date() }: { now?: Date } = {}): Promise<number> {
  const users = await seedUserIds(db);
  const groups = await seedGroupIds(db);
  const posts = [
    { group: groups.clubA, author: users.leader, hoursAgo: 2, title: 'Case prep night moves to Thursday',
      body: 'We are meeting Thursday at 6:00 pm in the Knight Management Center instead of Wednesday. Bring one case you want to practice.' },
    { group: groups.clubA, author: users.leader, hoursAgo: 50, title: 'Mock interview sign-ups are open',
      body: 'Second-years are running 30-minute mock interviews next week. Pick a time on the Events page.' },
    { group: groups.clubB, author: users.leader, hoursAgo: 26, title: 'Tasting fee is $40 this quarter',
      body: 'The fee covers six tastings in Autumn 2026. Pay at the first meeting; we do not take payments online.' },
    { group: groups.clubC, author: users.admin, hoursAgo: 5, title: 'Saturday hike: meet at the Arrillaga garage',
      body: 'We leave at 8:00 am sharp. Bring water and layers; it gets cold at the top.' },
    { group: groups.clubC, author: users.leader, hoursAgo: 120, title: 'Gear swap after the hike',
      body: 'Bring outdoor gear you no longer use. Anything left over goes to the Marketplace.' },
  ];
  await db.query('delete from announcements where author_id = any($1)', [[users.leader, users.admin]]);
  for (const p of posts) {
    const at = new Date(now.getTime() - p.hoursAgo * HOUR);
    await db.query(
      'insert into announcements (group_id, author_id, title, body, created_at, updated_at) values ($1, $2, $3, $4, $5, $5)',
      [p.group, p.author, p.title, p.body, at],
    );
  }
  // The test student follows one group, so their feed and home page have something in them.
  await db.query('insert into group_follows (user_id, group_id) values ($1, $2) on conflict do nothing', [users.student, groups.clubA]);
  return posts.length;
}
