'use client';
// The form behind the link in the sign-up email (#42): the student enters the
// password they chose, and only then is the link used up and a session
// started. Works without JavaScript too.

import { useActionState } from 'react';
import Link from 'next/link';
import { verifyEmailAction, type AuthFormState } from '@/lib/auth/actions.ts';
import { AuthField, FormError } from './AuthField.tsx';
import { LinkProblem } from './LinkProblem.tsx';

export function VerifyEmailForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(verifyEmailAction, {});
  if (state.link) {
    return (
      <div className="app-auth__form">
        <LinkProblem state={state.link} />
        <Link href="/verify-email" className="gso-btn gso-btn--primary">
          Get a new link
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="app-auth__form" noValidate>
      {state.formError && <FormError title="Couldn't finish signing up" body={state.formError} />}
      <input type="hidden" name="token" value={token} />
      <AuthField
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        help="The password you chose when you signed up."
        error={state.fieldErrors?.password}
      />
      <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? 'true' : undefined}>
        {pending ? 'Finishing…' : 'Finish signing up'}
      </button>
    </form>
  );
}
