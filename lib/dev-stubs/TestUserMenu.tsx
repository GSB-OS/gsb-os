// TEMPORARY: replace when the foundation lands.
//
// "Pick a test user": the account menu at the end of the header, until real
// sign-in exists. Renders nothing in production, and the server action it
// posts to refuses to run there too.

import { ChevronDown } from 'lucide-react';
import { currentUser, testUserSwitcherEnabled } from './current-user.ts';
import { SWITCHER_USERS, type Role } from './seed-data.ts';
import { switchTestUser } from './switch-test-user.ts';

const ROLE_LABELS: Record<Role, string> = {
  student: 'student',
  group_leader: 'group leader',
  admin: 'admin',
};

/** "Sam R.": first name and last initial, as in public lists. */
const shortName = (name: string) => {
  const [first, ...rest] = name.split(' ');
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
};

export async function TestUserMenu() {
  if (!testUserSwitcherEnabled()) return null;
  const user = await currentUser().catch(() => null);

  return (
    <details className="app-popover">
      <summary className="gso-btn gso-btn--ghost">
        {user ? shortName(user.name) : 'Pick a test user'}
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="app-popover__panel">
        <p className="body-sm app-popover__note">
          Dev only. Sign-in isn&apos;t built yet, so pick a test user. This menu doesn&apos;t show on the live site.
        </p>
        {user ? (
          <p className="body-sm app-popover__note">
            You&apos;re {user.name}, {ROLE_LABELS[user.role]}.
          </p>
        ) : (
          <p className="body-sm app-popover__note">No test users yet. Run npm run db:seed.</p>
        )}
        <form action={switchTestUser} className="app-popover__form">
          <div className="gso-field">
            <label className="gso-label" htmlFor="test-user">
              Pick a test user
            </label>
            <select id="test-user" name="email" className="gso-select" defaultValue={user?.email}>
              {SWITCHER_USERS.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.name} ({ROLE_LABELS[u.role]})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="gso-btn gso-btn--secondary">
            Switch user
          </button>
        </form>
      </div>
    </details>
  );
}
