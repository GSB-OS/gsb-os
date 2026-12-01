'use client';
// The sign-in form. Works without JavaScript too: the server action handles
// the post and re-renders the form with its errors.

import { useActionState } from 'react';
import { signInAction, type AuthFormState } from '@/lib/auth/actions.ts';
import { AuthField, FormError } from './AuthField.tsx';

/** `secondary`: Google is the main way to sign in, so this button steps back. */
export function SignInForm({ next, secondary = false }: { next: string; secondary?: boolean }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signInAction, {});
  return (
    <form action={action} className="app-auth__form" noValidate>
      {state.formError && <FormError title="Couldn't sign in" body={state.formError} />}
      <input type="hidden" name="next" value={next} />
      <AuthField id="email" label="Stanford email" type="email" autoComplete="username" defaultValue={state.values?.email} />
      <AuthField id="password" label="Password" type="password" autoComplete="current-password" />
      <button type="submit" className={`gso-btn ${secondary ? 'gso-btn--secondary' : 'gso-btn--primary'}`} aria-disabled={pending ? 'true' : undefined}>
        {pending ? 'Signing in…' : secondary ? 'Sign in with password' : 'Sign in'}
      </button>
    </form>
  );
}
