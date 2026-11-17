// /sign-in: email and password. Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth/index.ts';
import { safeNextPath } from '@/lib/auth/cookie.ts';
import { SignInForm } from '@/components/auth/SignInForm.tsx';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNextPath((await searchParams).next);
  if (await currentUser().catch(() => null)) redirect(next);
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Sign in</h1>
          <p className="gso-pagehead__lede">Use your Stanford email and your GSB OS password.</p>
        </div>
      </div>
      <div className="app-auth">
        <SignInForm next={next} />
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
