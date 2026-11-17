'use client';
// The sign-up form. Works without JavaScript too: the server action handles
// the post and re-renders the form with its errors. The password is never
// sent back to the browser, so it's empty after a failed submit.

import { useActionState } from 'react';
import { signUpAction, type AuthFormState } from '@/lib/auth/actions.ts';
import { NAME_MAX, PASSWORD_MAX } from '@/lib/auth/limits.ts';
import { AuthField, FormError } from './AuthField.tsx';

export function SignUpForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUpAction, {});
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="app-auth__form" noValidate>
      {state.formError && <FormError title="Couldn't create your account" body={state.formError} />}
      <AuthField
        id="name"
        label="Name"
        autoComplete="name"
        maxLength={NAME_MAX}
        defaultValue={state.values?.name}
        help="Classmates see your first name and last initial, like Sam R."
        error={errors.name}
      />
      <AuthField
        id="email"
        label="Stanford email"
        type="email"
        autoComplete="email"
        defaultValue={state.values?.email}
        help="Your @stanford.edu or @gsb.stanford.edu address."
        error={errors.email}
      />
      <AuthField
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX}
        help="Try a short phrase of 3 or 4 words. We check that it hasn't appeared in a data breach."
        error={errors.password}
      />
      <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? 'true' : undefined}>
        {pending ? 'Signing up…' : 'Sign up'}
      </button>
    </form>
  );
}
