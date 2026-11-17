// /sign-up: create a student account with a Stanford email. Copy follows
// design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth/index.ts';
import { SignUpForm } from '@/components/auth/SignUpForm.tsx';

export const metadata: Metadata = { title: 'Sign up' };
export const dynamic = 'force-dynamic';

export default async function SignUpPage() {
  if (await currentUser().catch(() => null)) redirect('/');
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Sign up</h1>
          <p className="gso-pagehead__lede">
            GSB OS is for Stanford students. We store your name, email, and a scrambled copy of your password, never
            the password itself.
          </p>
        </div>
      </div>
      <div className="app-auth">
        <SignUpForm />
        <p className="body app-auth__switch">
          Already have an account?{' '}
          <Link href="/sign-in" className="gso-link">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
