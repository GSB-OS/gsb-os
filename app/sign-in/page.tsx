// /sign-in: "Sign in with Google", for @stanford.edu accounts only. There's no
// password and no sign-up: the first sign-in creates the account. Copy follows
// design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth/index.ts';
import { safeNextPath } from '@/lib/auth/cookie.ts';
import { googleConfig, googleMessage } from '@/lib/auth/google.ts';
import { testSignInAllowed } from '@/lib/auth/test-sign-in.ts';
import { FormError } from '@/components/auth/AuthField.tsx';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; deleted?: string | string[]; google?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await currentUser().catch(() => null)) redirect(next);
  const google = googleConfig() !== null;
  const problem = googleMessage(params.google);
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Sign in</h1>
          <p className="gso-pagehead__lede">
            Use your @stanford.edu Google account. Your first sign-in creates your GSB OS account.
          </p>
        </div>
      </div>
      <div className="app-auth">
        {params.deleted === '1' && (
          <div className="gso-alert gso-alert--success" role="status">
            <CircleCheck aria-hidden="true" />
            <div>
              <p className="gso-alert__title">Account deleted</p>
              <p className="gso-alert__body">Your account and everything in it are gone. You can sign in again at any time to start over.</p>
            </div>
          </div>
        )}
        {problem && <FormError title="Couldn't sign in" body={problem} />}
        {google ? (
          <p className="app-auth__actions">
            {/* A plain link, not <Link>: Next.js must not prefetch it. */}
            <a href={`/auth/google?next=${encodeURIComponent(next)}`} className="gso-btn gso-btn--primary">
              Sign in with Google
            </a>
          </p>
        ) : (
          <p className="body">Google sign-in isn't set up here.</p>
        )}
        <p className="body app-auth__switch">
          New here?{' '}
          <Link href="/about" className="gso-link">
            See what GSB OS does
          </Link>
        </p>
        <p className="body app-auth__switch">
          Had a GSB OS password? You don't need it anymore. Signing in with Google opens the same account.
        </p>
        {testSignInAllowed() && (
          <p className="body app-auth__switch">
            Not the live site:{' '}
            <Link href={`/sign-in/test?next=${encodeURIComponent(next)}`} className="gso-link">
              sign in as a test user
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
