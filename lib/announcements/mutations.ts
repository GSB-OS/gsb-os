// Changing announcements and follows. Every function takes the viewer as
// currentUser() returned it and checks permissions here, on the server, so
// hiding a button is never the only protection.

import { listGroups, type Db, type User } from './foundation.ts';
import { POSTS_PER_DAY, REFUSALS, canEdit, canPost, validateAnnouncement } from './rules.js';

export type Refusal = keyof typeof REFUSALS;
export type FieldErrors = Partial<Record<'groupId' | 'title' | 'body', string>>;
export type FormInput = { groupId?: unknown; title?: unknown; body?: unknown };

export type SaveResult =
  | { ok: true; id: number }
  | { ok: false; refusal: Refusal; retryAt?: Date }
  | { ok: false; errors: FieldErrors };

const DAY_MS = 24 * 60 * 60 * 1000;

async function groupIds(db: Db): Promise<Set<number>> {
  return new Set((await listGroups(db)).map((g) => g.id));
}

/** Posts an announcement, unless the viewer can't post or has hit the daily limit. */
export async function createAnnouncement(
  db: Db,
  viewer: User | null,
  input: FormInput,
  { now = new Date(), limit = POSTS_PER_DAY }: { now?: Date; limit?: number } = {},
): Promise<SaveResult> {
  if (!viewer || !canPost(viewer)) return { ok: false, refusal: 'cannot_post' };
  const checked = validateAnnouncement(input, await groupIds(db));
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const { groupId, title, body } = checked.value;
  return db.transaction(async (tx) => {
    // One post at a time per author, so two submits can't both take the last slot.
    await tx.query("select pg_advisory_xact_lock(hashtext('announcements:create'), $1)", [viewer.id]);
    const recent = await tx.query<{ created_at: Date | string }>(
      'select created_at from announcements where author_id = $1 and created_at > $2 order by created_at',
      [viewer.id, new Date(now.getTime() - DAY_MS)],
    );
    if (recent.length >= limit) {
      const freesUp = new Date(recent[recent.length - limit].created_at);
      return { ok: false, refusal: 'post_limit', retryAt: new Date(freesUp.getTime() + DAY_MS) };
    }
    const [{ id }] = await tx.query<{ id: number }>(
      `insert into announcements (group_id, author_id, title, body, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $5) returning id`,
      [groupId, viewer.id, title, body, now],
    );
    return { ok: true, id };
  });
}

async function loadForEdit(db: Db, viewer: User | null, id: number) {
  const [row] = await db.query<{ author_id: number | null }>('select author_id from announcements where id = $1', [id]);
  if (!row) return { ok: false as const, refusal: 'not_found' as const };
  if (!canEdit(viewer, { authorId: row.author_id })) return { ok: false as const, refusal: 'cannot_edit' as const };
  return { ok: true as const };
}

/** Saves changes. Only the author (still a leader or admin) or an admin. */
export async function updateAnnouncement(
  db: Db,
  viewer: User | null,
  id: number,
  input: FormInput,
  { now = new Date() }: { now?: Date } = {},
): Promise<SaveResult> {
  const allowed = await loadForEdit(db, viewer, id);
  if (!allowed.ok) return allowed;
  const checked = validateAnnouncement(input, await groupIds(db));
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const { groupId, title, body } = checked.value;
  await db.query('update announcements set group_id = $2, title = $3, body = $4, updated_at = $5 where id = $1', [
    id, groupId, title, body, now,
  ]);
  return { ok: true, id };
}

/** Deletes an announcement. Only the author (still a leader or admin) or an admin. */
export async function deleteAnnouncement(
  db: Db,
  viewer: User | null,
  id: number,
): Promise<{ ok: true } | { ok: false; refusal: Refusal }> {
  const allowed = await loadForEdit(db, viewer, id);
  if (!allowed.ok) return allowed;
  await db.query('delete from announcements where id = $1', [id]);
  return { ok: true };
}

/** Follows or unfollows a group. Safe to repeat. Returns false if the group doesn't exist. */
export async function setFollowing(db: Db, viewer: User, groupId: number, follow: boolean): Promise<boolean> {
  if (!(await groupIds(db)).has(groupId)) return false;
  if (follow) {
    await db.query('insert into group_follows (user_id, group_id) values ($1, $2) on conflict do nothing', [viewer.id, groupId]);
  } else {
    await db.query('delete from group_follows where user_id = $1 and group_id = $2', [viewer.id, groupId]);
  }
  return true;
}
