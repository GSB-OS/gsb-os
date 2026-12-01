// /sign-in/test: the seeded test users' sign-in, for local development, the
// end-to-end tests and previews. Doesn't exist in production.

import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth/index.ts';
import { safeNextPath } from '@/lib/auth/cookie.ts';
import { testSignInAllowed } from '@/lib/auth/test-sign-in.ts';
import { TestSignInForm } from '@/components/auth/TestSignInForm.tsx';

export const metadata: Metadata = { title: 'Test sign-in' };
export const dynamic = 'force-dynamic';

export default async function TestSignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (!testSignInAllowed()) notFound();
  const next = safeNextPath((await searchParams).next);
  if (await currentUser().catch(() => null)) redirect(next);
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Test sign-in</h1>
          <p className="gso-pagehead__lede">For the seeded test users only. This page isn't on the live site.</p>
        </div>
      </div>
      <div className="app-auth">
        <TestSignInForm next={next} />
      </div>
    </div>
  );
}
