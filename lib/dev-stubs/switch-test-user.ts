'use server';
// TEMPORARY: replace when the foundation lands.
//
// Server action behind the "Pick a test user" switcher. Refuses to run in
// production, and only accepts the switcher's own seeded users.

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { TEST_USER_COOKIE, testUserSwitcherEnabled } from './current-user.ts';
import { SWITCHER_USERS } from './seed-data.ts';

export async function switchTestUser(formData: FormData): Promise<void> {
  if (!testUserSwitcherEnabled()) throw new Error('The test user switcher is only available in development.');
  const email = formData.get('email');
  if (!SWITCHER_USERS.some((u) => u.email === email)) return;
  (await cookies()).set(TEST_USER_COOKIE, String(email), { httpOnly: true, sameSite: 'lax', path: '/' });
  revalidatePath('/', 'layout');
}
