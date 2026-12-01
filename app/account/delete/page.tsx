// /account/delete: deleting your own account (SA-04, #44). The work is in
// lib/auth/delete-account.ts. Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { TriangleAlert } from 'lucide-react';
import { getDb } from '@/lib/db/db.ts';
import { requireUser } from '@/lib/auth/index.ts';
import { SESSION_COOKIE } from '@/lib/auth/cookie.ts';
import { googleConfig } from '@/lib/auth/google.ts';
import { isRecentSession } from '@/lib/auth/session.ts';
import { DeleteAccountForm } from '@/components/auth/DeleteAccountForm.tsx';

export const metadata: Metadata = { title: 'Delete your account' };
export const dynamic = 'force-dynamic';

export default async function DeleteAccountPage() {
  const user = await requireUser('/account/delete');
  const db = await getDb();
  const confirmed = await isRecentSession(db, (await cookies()).get(SESSION_COOKIE)?.value);
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Delete your account</h1>
          <p className="gso-pagehead__lede">Signed in as {user.email}.</p>
        </div>
      </div>
      <div className="app-auth">
        <div className="gso-alert gso-alert--warning">
          <TriangleAlert aria-hidden="true" />
          <div>
            <p className="gso-alert__title">Delete your GSB OS account? This can't be undone.</p>
            <ul className="gso-alert__body app-delete__list">
              <li>Your listings and their photos are deleted.</li>
              <li>Your course reviews and bidding tips are deleted.</li>
              <li>Your event sign-ups are deleted, and your spots go to the next students on the waitlist.</li>
              <li>Rides you posted are deleted for everyone in them, and you leave the rides you joined.</li>
              <li>Events you organized stay up, without your name.</li>
            </ul>
          </div>
        </div>
        {confirmed ? (
          <DeleteAccountForm />
        ) : !googleConfig() ? (
          <p className="body">To confirm it's you, sign out and sign in again. Then come back to this page.</p>
        ) : (
          <>
            <p className="body">To confirm it's you, sign in with Google again. Then you can delete your account.</p>
            <p className="app-auth__actions">
              {/* A plain link, not <Link>: Next.js must not prefetch it. */}
              <a href="/auth/google?next=%2Faccount%2Fdelete" className="gso-btn gso-btn--primary">
                Sign in with Google again
              </a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
