'use client';
// A form's submit button that shows the action is under way ("Signing up…")
// and ignores further clicks until it finishes, so a slow connection can't
// send the same sign-up, leave or cancel twice. aria-disabled rather than
// disabled, so the button keeps focus and screen readers still read it.

import { useFormStatus } from 'react-dom';
import type { ReactNode } from 'react';

export function SubmitButton({
  children,
  pendingLabel,
  className,
}: {
  children: ReactNode;
  pendingLabel: string;
  className: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      aria-disabled={pending ? true : undefined}
      onClick={(e) => {
        if (pending) e.preventDefault();
      }}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
