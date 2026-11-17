// Everything that changes Announcements data: follow, unfollow, post, edit
// and delete. Each function takes the database and the viewer explicitly, so
// the server actions in actions.ts stay thin and the tests run these against
// PGlite. The rules come from rules.ts, and this file applies them.

import { getGroup, type Db } from './foundation.ts';
import { countRecentPosts } from './queries.ts';
import { formatDateTime } from './format.ts';
import {
  canManageAnnouncement,
  canPost,
  canPostFor,
  parseId,
  postingLimitProblem,
  validateAnnouncement,
  type AnnouncementInput,
  type FieldErrors,
  type Refusal,
  type Viewer,
} from './rules.ts';

// --- Follow and unfollow -----------------------------------------------------

export type FollowResult = { ok: true } | { ok: false; refusal: 'not_signed_in' | 'group_not_found' };

/** Follow a group. Following one you already follow changes nothing. */
export async function followGroup(db: Db, viewer: Viewer, groupId: number, { now }: { now: Date }): Promise<FollowResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  if (!(await getGroup(db, groupId))) return { ok: false, refusal: 'group_not_found' };
  await db.query(
    'insert into group_followers (group_id, user_id, created_at) values ($1, $2, $3) on conflict do nothing',
    [groupId, viewer.id, now],
  );
  return { ok: true };
}

/** Unfollow a group. Unfollowing one you don't follow changes nothing. */
export async function unfollowGroup(db: Db, viewer: Viewer, groupId: number): Promise<FollowResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  await db.query('delete from group_followers where group_id = $1 and user_id = $2', [groupId, viewer.id]);
  return { ok: true };
}

// --- Post, edit and delete ---------------------------------------------------

export type FormInput = AnnouncementInput & { groupId?: unknown };

export type SaveResult =
  | { ok: true; id: number }
  | { ok: false; refusal: Refusal }
  | { ok: false; errors: FieldErrors }
  /** The daily posting limit, with the text to show. */
  | { ok: false; limit: string };

/**
 * Group leaders and admins, for a group canPostFor() allows, at most
 * LIMITS.perDay a day. The viewer becomes the author.
 *
 * The count and the insert run in one transaction holding a lock for this
 * author, so two posts sent at the same moment can't both slip under the
 * limit.
 */
export async function createAnnouncement(
  db: Db,
  viewer: Viewer,
  input: FormInput,
  { now }: { now: Date },
): Promise<SaveResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  if (!canPost(viewer)) return { ok: false, refusal: 'cannot_post' };

  const groupId = parseId(input.groupId);
  const validation = validateAnnouncement(input);
  const errors: FieldErrors = validation.ok ? {} : { ...validation.errors };
  if (groupId === null || !(await getGroup(db, groupId))) errors.groupId = 'Choose a group from the list.';
  else if (!canPostFor(viewer, groupId)) return { ok: false, refusal: 'cannot_post_for_group' };
  if (!validation.ok || groupId === null || errors.groupId) return { ok: false, errors };
  const v = validation.value;

  return db.transaction(async (tx): Promise<SaveResult> => {
    // 1 is this module's lock namespace, and the second key is the author.
    await tx.query('select pg_advisory_xact_lock(1, $1)', [viewer.id]);
    const problem = postingLimitProblem(await countRecentPosts(tx, viewer.id, { now }), now, formatDateTime);
    if (problem) return { ok: false, limit: problem };
    const [{ id }] = await tx.query<{ id: number }>(
      `insert into announcements (group_id, author_id, title, body, pinned, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $6) returning id`,
      [groupId, viewer.id, v.title, v.body, v.pinned, now],
    );
    return { ok: true, id };
  });
}

type Owned = { id: number; authorId: number | null };

async function loadOwned(db: Db, id: number): Promise<Owned | null> {
  const [r] = await db.query<{ id: number; author_id: number | null }>(
    'select id, author_id from announcements where id = $1',
    [id],
  );
  return r ? { id: r.id, authorId: r.author_id } : null;
}

/**
 * The author or an admin changes the title, body and pinned. The group stays
 * the same. To move an announcement, delete it and post it again.
 */
export async function updateAnnouncement(
  db: Db,
  viewer: Viewer,
  id: number,
  input: AnnouncementInput,
  { now }: { now: Date },
): Promise<SaveResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  const existing = await loadOwned(db, id);
  if (!existing) return { ok: false, refusal: 'not_found' };
  if (!canManageAnnouncement(viewer, existing)) return { ok: false, refusal: 'cannot_manage' };
  const validation = validateAnnouncement(input);
  if (!validation.ok) return { ok: false, errors: validation.errors };
  const v = validation.value;
  await db.query('update announcements set title = $2, body = $3, pinned = $4, updated_at = $5 where id = $1', [
    id,
    v.title,
    v.body,
    v.pinned,
    now,
  ]);
  return { ok: true, id };
}

export type DeleteResult = { ok: true; title: string; byAuthor: boolean } | { ok: false; refusal: Refusal };

/**
 * The author deletes their announcement, or an admin removes anyone's. Gone
 * for good, for everyone. `byAuthor` tells the page which word to use
 * ("deleted" or "removed").
 */
export async function deleteAnnouncement(db: Db, viewer: Viewer, id: number): Promise<DeleteResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  const existing = await loadOwned(db, id);
  if (!existing) return { ok: false, refusal: 'not_found' };
  if (!canManageAnnouncement(viewer, existing)) return { ok: false, refusal: 'cannot_manage' };
  const rows = await db.query<{ title: string }>('delete from announcements where id = $1 returning title', [id]);
  if (!rows[0]) return { ok: false, refusal: 'not_found' };
  return { ok: true, title: rows[0].title, byAuthor: existing.authorId === viewer.id };
}
