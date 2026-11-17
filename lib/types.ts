// Shared types used across modules. Owned by the foundation (Yerbatyr).
// Changes here are shared changes: announce them in the group chat first.

export type Role = 'student' | 'group_leader' | 'admin';

export const ROLES: readonly Role[] = ['student', 'group_leader', 'admin'];

/** A signed-in student, as returned by currentUser(). Never includes the password hash. */
export type User = { id: number; email: string; name: string; role: Role };
