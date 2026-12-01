'use client';
// The confirmation step for deleting an account: the student enters their
// password again, or, if they sign in with Google and have none, has signed
// in during the last 10 minutes. Copy follows design-system/voice-and-writing.md
// (Destructive actions).

import Link from 'next/link';
import { useActionState } from 'react';
import { deleteAccountAction, type DeleteAccountState } from '@/lib/auth/actions.ts';
import { AuthField, FormError } from './AuthField.tsx';

export function DeleteAccountForm({ password }: { password: boolean }) {
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(deleteAccountAction, {});
  return (
    <form action={action} className="app-auth__form" noValidate>
      {state.formError && <FormError title="Couldn't delete your account" body={state.formError} />}
      {password && (
        <AuthField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          help="Enter your password to confirm it's you."
          error={state.passwordError}
        />
      )}
      <div className="app-auth__actions">
        <button type="submit" className="gso-btn gso-btn--danger" aria-disabled={pending ? 'true' : undefined}>
          {pending ? 'Deleting your account…' : 'Delete my account'}
        </button>
        <Link href="/" className="gso-btn gso-btn--ghost">
          Keep my account
        </Link>
      </div>
    </form>
  );
}
