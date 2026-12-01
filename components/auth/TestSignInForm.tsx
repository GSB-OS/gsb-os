'use client';
// The test users' sign-in form (/sign-in/test). Works without JavaScript too:
// the server action handles the post and re-renders the form with its errors.

import { useActionState } from 'react';
import { testSignInAction, type AuthFormState } from '@/lib/auth/actions.ts';
import { AuthField, FormError } from './AuthField.tsx';

export function TestSignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(testSignInAction, {});
  return (
    <form action={action} className="app-auth__form" noValidate>
      {state.formError && <FormError title="Couldn't sign in" body={state.formError} />}
      <input type="hidden" name="next" value={next} />
      <AuthField id="email" label="Stanford email" type="email" autoComplete="username" defaultValue={state.values?.email} />
      <AuthField id="password" label="Password" type="password" autoComplete="current-password" />
      <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? 'true' : undefined}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
