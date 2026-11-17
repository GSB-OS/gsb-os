// One labeled input for the sign-in and sign-up forms, following
// design-system/components/TextField.md: label, input, help, then the error,
// linked with aria-describedby and aria-invalid.

import { CircleX } from 'lucide-react';

type Props = {
  id: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  autoComplete: string;
  defaultValue?: string;
  help?: string;
  error?: string;
  maxLength?: number;
};

export function AuthField({ id, label, type = 'text', autoComplete, defaultValue, help, error, maxLength }: Props) {
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="gso-field">
      <label className="gso-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        className="gso-input"
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        maxLength={maxLength}
        required
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        spellCheck={type === 'text' ? undefined : false}
        autoCapitalize={type === 'text' ? undefined : 'none'}
      />
      {help && (
        <p className="gso-help" id={helpId}>
          {help}
        </p>
      )}
      {error && (
        <p className="gso-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

/** The alert at the top of a form after a failed submit (design-system/components/Alert.md). */
export function FormError({ title, body }: { title: string; body: string }) {
  return (
    <div className="gso-alert gso-alert--error" role="alert">
      <CircleX aria-hidden="true" />
      <div>
        <p className="gso-alert__title">{title}</p>
        <p className="gso-alert__body">{body}</p>
      </div>
    </div>
  );
}
