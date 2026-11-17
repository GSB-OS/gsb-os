// Which group leaders lead which groups (SA-16, issue #56), in the
// Events-owned group_leaders table (db/migrations/events/004_group_leaders.sql).
//
// - Admins host events under any group, and assign leaders to groups on
//   /events/group-leaders.
// - A group leader hosts events only under groups they lead, or with no host
//   group. Editing an event may keep the group it already has, so a leader
//   who stopped leading a group can still fix a typo in their own event.

import { getGroup, getUserRole, listGroups, listUsersWithRole, type Db, type Group, type User } from './foundation.ts';

type Viewer = Pick<User, 'id' | 'role'> | null;

/** Text for every refusal here, per voice-and-writing.md. */
export const LEADER_MESSAGES = Object.freeze({
  cannot_assign: 'Only admins can choose group leaders.',
  group_not_found: "We couldn't find that group. Choose one from the list.",
  not_a_leader: 'Choose someone with the group leader role.',
  not_your_group: 'Choose a group you lead, or none.',
});
export type LeaderRefusal = keyof typeof LEADER_MESSAGES;

/** Whether `userId` leads `groupId`. */
export async function leadsGroup(db: Db, userId: number, groupId: number): Promise<boolean> {
  const rows = await db.query('select 1 from group_leaders where user_id = $1 and group_id = $2', [userId, groupId]);
  return rows.length > 0;
}

/** The groups `userId` leads, by name. */
export async function groupsLedBy(db: Db, userId: number): Promise<Group[]> {
  return db.query<Group>(
    `select g.id, g.name from groups g join group_leaders l on l.group_id = g.id
      where l.user_id = $1 order by g.name, g.id`,
    [userId],
  );
}

/**
 * The groups the viewer may choose in the event form: every group for
 * admins, the groups they lead for leaders, plus `keep` (an event's current
 * group, so the edit form can show it).
 */
export async function hostGroupsFor(db: Db, viewer: Viewer, { keep = null }: { keep?: number | null } = {}): Promise<Group[]> {
  if (!viewer) return [];
  if (viewer.role === 'admin') return listGroups(db);
  if (viewer.role !== 'group_leader') return [];
  const led = await groupsLedBy(db, viewer.id);
  if (keep !== null && !led.some((g) => g.id === keep)) {
    const current = await getGroup(db, keep);
    if (current) return [...led, current].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  }
  return led;
}

/**
 * Whether the viewer may host an event under `groupId` (null: no group, which
 * anyone who can create events may choose). `currentGroupId` is the event's
 * group when editing: keeping it is always allowed.
 */
export async function mayHostAs(
  db: Db,
  viewer: Viewer,
  groupId: number | null,
  { currentGroupId = null }: { currentGroupId?: number | null } = {},
): Promise<boolean> {
  if (groupId === null) return true;
  if (!viewer) return false;
  if (viewer.role === 'admin') return true;
  if (groupId === currentGroupId) return true;
  return viewer.role === 'group_leader' && (await leadsGroup(db, viewer.id, groupId));
}

export type Leadership = { group: Group; leaders: { id: number; name: string }[] };

/** Every group with its leaders, for the admin page. */
export async function listLeaderships(db: Db): Promise<Leadership[]> {
  const groups = await listGroups(db);
  const rows = await db.query<{ group_id: number; user_id: number }>(
    'select group_id, user_id from group_leaders order by group_id, user_id',
  );
  const candidates = await listUsersWithRole(db, 'group_leader');
  const admins = await listUsersWithRole(db, 'admin');
  const nameOf = new Map([...candidates, ...admins].map((u) => [u.id, u.name]));
  return groups.map((group) => ({
    group,
    leaders: rows
      .filter((r) => r.group_id === group.id)
      .map((r) => ({ id: r.user_id, name: nameOf.get(r.user_id) ?? 'Former group leader' }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** People an admin can make a group's leader: users with the group leader role. */
export function leaderCandidates(db: Db): Promise<{ id: number; name: string }[]> {
  return listUsersWithRole(db, 'group_leader');
}

type ChangeResult = { ok: true } | { ok: false; refusal: LeaderRefusal };

/** Admins only: makes `userId` (a group leader) a leader of `groupId`. Adding twice is fine. */
export async function addGroupLeader(
  db: Db,
  viewer: Viewer,
  { groupId, userId }: { groupId: number; userId: number },
): Promise<ChangeResult> {
  if (viewer?.role !== 'admin') return { ok: false, refusal: 'cannot_assign' };
  if (!(await getGroup(db, groupId))) return { ok: false, refusal: 'group_not_found' };
  if ((await getUserRole(db, userId)) !== 'group_leader') return { ok: false, refusal: 'not_a_leader' };
  await db.query('insert into group_leaders (group_id, user_id) values ($1, $2) on conflict do nothing', [groupId, userId]);
  return { ok: true };
}

/** Admins only: `userId` no longer leads `groupId`. Their existing events keep the group. */
export async function removeGroupLeader(
  db: Db,
  viewer: Viewer,
  { groupId, userId }: { groupId: number; userId: number },
): Promise<ChangeResult> {
  if (viewer?.role !== 'admin') return { ok: false, refusal: 'cannot_assign' };
  await db.query('delete from group_leaders where group_id = $1 and user_id = $2', [groupId, userId]);
  return { ok: true };
}
