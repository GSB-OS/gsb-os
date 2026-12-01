'use client';
// The last step for deleting an account, shown to someone who signed in during
// the last 10 minutes. Copy follows design-system/voice-and-writing.md
// (Destructive actions).

import Link from 'next/link';
import { useActionState } from 'react';
import { deleteAccountAction, type DeleteAccountState } from '@/lib/auth/actions.ts';
import { FormError } from './AuthField.tsx';

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(deleteAccountAction, {});
  return (
    <form action={action} className="app-auth__form">
      {state.formError && <FormError title="Couldn't delete your account" body={state.formError} />}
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
