// Seed users and groups for development and preview databases. Names and
// addresses are made up; nothing here is a real person. They sign in with
// the password in SEED_USER_PASSWORD (.env.local), never one written here.

import type { Role } from '../types.ts';

export type { Role };

export type SeedUser = {
  key: 'student' | 'leader' | 'admin' | 's2' | 's3' | 's4' | 's5';
  email: string;
  name: string;
  role: Role;
};

export const SEED_USERS: readonly SeedUser[] = [
  { key: 'student', email: 'test.student@stanford.edu', name: 'Sam Rivera', role: 'student' },
  { key: 'leader', email: 'test.leader@stanford.edu', name: 'Jordan Lee', role: 'group_leader' },
  { key: 'admin', email: 'test.admin@stanford.edu', name: 'Taylor Kim', role: 'admin' },
  // Extra students so the seed events have sign-ups and a waitlist.
  { key: 's2', email: 'test.student2@stanford.edu', name: 'Casey Park', role: 'student' },
  { key: 's3', email: 'test.student3@stanford.edu', name: 'Riley Shah', role: 'student' },
  { key: 's4', email: 'test.student4@stanford.edu', name: 'Morgan Diaz', role: 'student' },
  { key: 's5', email: 'test.student5@stanford.edu', name: 'Avery Moreno', role: 'student' },
];

export type SeedGroup = { key: 'clubA' | 'clubB' | 'clubC'; name: string; slug: string };

export const SEED_GROUPS: readonly SeedGroup[] = [
  { key: 'clubA', name: 'Consulting Club', slug: 'consulting-club' },
  { key: 'clubB', name: 'Wine Circle', slug: 'wine-circle' },
  { key: 'clubC', name: 'Outdoors Club', slug: 'outdoors-club' },
];

/**
 * Which seed users lead which seed groups (group_leaders, migration 004).
 * The seeded leader leads the two groups whose events they organize in the
 * Events seed, and not the Outdoors Club, so both cases can be tried.
 */
export const SEED_GROUP_LEADERS: readonly { user: SeedUser['key']; group: SeedGroup['key'] }[] = [
  { user: 'leader', group: 'clubA' },
  { user: 'leader', group: 'clubB' },
];
