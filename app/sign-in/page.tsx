// /sign-in: Google (where it's set up), or email and password. Copy follows
// design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth/index.ts';
import { safeNextPath } from '@/lib/auth/cookie.ts';
import { googleConfig, googleMessage } from '@/lib/auth/google.ts';
import { FormError } from '@/components/auth/AuthField.tsx';
import { SignInForm } from '@/components/auth/SignInForm.tsx';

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
            {google ? 'Use your Stanford Google account.' : 'Use your Stanford email and your GSB OS password.'}
          </p>
        </div>
      </div>
      <div className="app-auth">
        {params.deleted === '1' && (
          <div className="gso-alert gso-alert--success" role="status">
            <CircleCheck aria-hidden="true" />
            <div>
              <p className="gso-alert__title">Account deleted</p>
              <p className="gso-alert__body">Your account and everything in it are gone. You can sign up again at any time.</p>
            </div>
          </div>
        )}
        {problem && <FormError title="Couldn't sign in" body={problem} />}
        {google && (
          <>
            {/* A plain link, not <Link>: Next.js must not prefetch it. */}
            <p className="app-auth__actions">
              <a href={`/auth/google?next=${encodeURIComponent(next)}`} className="gso-btn gso-btn--primary">
                Sign in with Google
              </a>
            </p>
            <p className="body">
              Forgot your GSB OS password? Sign in with Google to get back into your account. After that, you'll always
              use Google, and your old password stops working.
            </p>
            <h2 className="heading-2">Or use your GSB OS password</h2>
          </>
        )}
        <SignInForm next={next} secondary={google} />
        <p className="body app-auth__switch">
          New to GSB OS?{' '}
          <Link href="/sign-up" className="gso-link">
            Sign up with your Stanford email
          </Link>
        </p>
      </div>
    </div>
  );
}
