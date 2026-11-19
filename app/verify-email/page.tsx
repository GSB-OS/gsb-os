// /verify-email: where the link in the sign-up email lands (#42, SA-02).
// With a working link: enter your password to finish signing up. Opening the
// page doesn't use the link up, so a mail scanner that follows links can't
// either. With an expired, used or unknown link, or none: say so, and offer
// "Send the link again". Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth/index.ts';
import { getDb } from '@/lib/db/db.ts';
import { linkState, type LinkState } from '@/lib/auth/verification.ts';
import { LinkProblem } from '@/components/auth/LinkProblem.tsx';
import { ResendLinkForm } from '@/components/auth/ResendLinkForm.tsx';
import { VerifyEmailForm } from '@/components/auth/VerifyEmailForm.tsx';

// The token is in the URL, so never send it on in a Referer header.
export const metadata: Metadata = { title: 'Finish signing up', referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  if (await currentUser().catch(() => null)) redirect('/');
  const { token } = await searchParams;
  const value = typeof token === 'string' ? token : '';
  let state: LinkState | null = null;
  if (value) {
    try {
      state = await linkState(await getDb(), value);
    } catch (e) {
      console.error('Checking a sign-up link failed:', (e as Error).message);
      state = 'unknown';
    }
  }

  if (state === 'ok') {
    return (
      <div className="gso-container">
        <div className="gso-pagehead">
          <div>
            <h1 className="gso-pagehead__title">Finish signing up</h1>
            <p className="gso-pagehead__lede">Enter the password you chose when you signed up, and you're in.</p>
          </div>
        </div>
        <div className="app-auth">
          <VerifyEmailForm token={value} />
        </div>
      </div>
    );
  }

  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Get a new sign-up link</h1>
          <p className="gso-pagehead__lede">
            Enter the Stanford email you signed up with. If it has a sign-up to finish, we'll email it a new link.
          </p>
        </div>
      </div>
      <div className="app-auth">
        {state && <LinkProblem state={state} />}
        <ResendLinkForm />
        <p className="body app-auth__switch">
          Already finished signing up?{' '}
          <Link href="/sign-in" className="gso-link">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
