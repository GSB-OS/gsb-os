'use client';
// "Send the link again" (#42). Shown under the sign-up confirmation, with the
// address already filled in, and on /verify-email, where the student types
// it. The answer is the same whether or not the address has an account (#50).

import { useActionState } from 'react';
import { CircleCheck } from 'lucide-react';
import { resendVerificationAction, type AuthFormState } from '@/lib/auth/actions.ts';
import { AuthField, FormError } from './AuthField.tsx';

export function ResendLinkForm({ email }: { email?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(resendVerificationAction, {});
  return (
    <form action={action} className="app-auth__form" noValidate>
      {state.sentTo && (
        <div className="gso-alert gso-alert--success" role="status">
          <CircleCheck aria-hidden="true" />
          <div>
            <p className="gso-alert__title">Check your Stanford email</p>
            <p className="gso-alert__body">
              If {state.sentTo} has a GSB OS sign-up, we sent it a new message. Links expire after 30 minutes.
            </p>
          </div>
        </div>
      )}
      {state.formError && <FormError title="Couldn't send the link" body={state.formError} />}
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <AuthField
          id="email"
          label="Stanford email"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email}
          help="The address you signed up with."
          error={state.fieldErrors?.email}
        />
      )}
      {email && state.fieldErrors?.email && <p className="gso-error">{state.fieldErrors.email}</p>}
      <button
        type="submit"
        className={`gso-btn ${email ? 'gso-btn--secondary' : 'gso-btn--primary'}`}
        aria-disabled={pending ? 'true' : undefined}
      >
        {pending ? 'Sending…' : 'Send the link again'}
      </button>
    </form>
  );
}
