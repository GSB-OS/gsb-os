// The account menu at the end of the header: who's signed in, Sign out,
// Sign out everywhere (which ends the student's sessions on every device), and
// a link to delete the account.
// Signed-out visitors (on the sign-in and sign-up pages) get a Sign in link.

import Link from 'next/link';
import { ChevronDown, LogOut } from 'lucide-react';
import { currentUser } from '@/lib/auth/index.ts';
import { signOutAction, signOutEverywhereAction } from '@/lib/auth/actions.ts';
import type { Role } from '@/lib/types.ts';

const ROLE_LABELS: Record<Role, string> = {
  student: 'Student',
  group_leader: 'Group leader',
  admin: 'Admin',
};

/** "Sam R.": first name and last initial, as in public lists. */
export const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
};

export async function AccountMenu() {
  const user = await currentUser().catch(() => null);
  if (!user) {
    return (
      <Link href="/sign-in" className="gso-btn gso-btn--ghost">
        Sign in
      </Link>
    );
  }
  return (
    <details className="app-popover">
      {/* The label starts with the visible name (WCAG 2.5.3) and says what the button opens. */}
      <summary className="gso-btn gso-btn--ghost" aria-label={`${shortName(user.name)}, account menu`}>
        {shortName(user.name)}
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="app-popover__panel">
        <div>
          <p className="body">{user.name}</p>
          <p className="body-sm app-popover__note">{user.email}</p>
          {user.role !== 'student' && <p className="body-sm app-popover__note">{ROLE_LABELS[user.role]}</p>}
        </div>
        <form action={signOutAction} className="app-popover__form">
          <button type="submit" className="gso-btn gso-btn--secondary">
            <LogOut aria-hidden="true" />
            Sign out
          </button>
        </form>
        <form action={signOutEverywhereAction} className="app-popover__form">
          <button type="submit" className="gso-btn gso-btn--ghost" aria-describedby="sign-out-everywhere-help">
            Sign out everywhere
          </button>
          <p className="body-sm app-popover__note" id="sign-out-everywhere-help">
            Signs you out on every device, including this one.
          </p>
        </form>
        <Link href="/account/delete" className="gso-link body-sm">
          Delete account
        </Link>
      </div>
    </details>
  );
}
