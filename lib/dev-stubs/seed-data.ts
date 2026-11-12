// TEMPORARY: replace when the foundation lands.
//
// Stand-in seed users and groups. The foundation's seed script will own the
// real ones. Names and addresses are made up; nothing here is a real person.

export type Role = 'student' | 'group_leader' | 'admin';

export type SeedUser = {
  key: 'student' | 'leader' | 'admin' | 's2' | 's3' | 's4' | 's5';
  email: string;
  name: string;
  role: Role;
  /** Offered in the "Pick a test user" switcher. */
  switcher: boolean;
};

export const SEED_USERS: readonly SeedUser[] = [
  { key: 'student', email: 'test.student@stanford.edu', name: 'Sam Rivera', role: 'student', switcher: true },
  { key: 'leader', email: 'test.leader@stanford.edu', name: 'Jordan Lee', role: 'group_leader', switcher: true },
  { key: 'admin', email: 'test.admin@stanford.edu', name: 'Taylor Kim', role: 'admin', switcher: true },
  // Extra students so the seed events have sign-ups and a waitlist.
  { key: 's2', email: 'test.student2@stanford.edu', name: 'Casey Park', role: 'student', switcher: false },
  { key: 's3', email: 'test.student3@stanford.edu', name: 'Riley Shah', role: 'student', switcher: false },
  { key: 's4', email: 'test.student4@stanford.edu', name: 'Morgan Diaz', role: 'student', switcher: false },
  { key: 's5', email: 'test.student5@stanford.edu', name: 'Avery Moreno', role: 'student', switcher: false },
];

export const SWITCHER_USERS = SEED_USERS.filter((u) => u.switcher);
export const DEFAULT_TEST_USER = SWITCHER_USERS[0];

export type SeedGroup = { key: 'clubA' | 'clubB' | 'clubC'; name: string; slug: string };

export const SEED_GROUPS: readonly SeedGroup[] = [
  { key: 'clubA', name: 'Consulting Club', slug: 'consulting-club' },
  { key: 'clubB', name: 'Wine Circle', slug: 'wine-circle' },
  { key: 'clubC', name: 'Outdoors Club', slug: 'outdoors-club' },
];
