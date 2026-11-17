'use client';
// The "Add a tip" form on a course page. addTipAction checks the text and the
// limits again and keeps what the student typed if something's wrong.

import { useActionState } from 'react';
import { CircleX } from 'lucide-react';
import { addTipAction, type TipFormState } from '@/lib/academics/actions.ts';
import { TIP_LIMITS } from '@/lib/academics/validation.ts';

export default function TipForm({ slug }: { slug: string }) {
  const [state, formAction, saving] = useActionState<TipFormState, FormData>(addTipAction, null);
  const errors = state?.errors ?? {};

  return (
    <form action={formAction} className="review-form" noValidate>
      <input type="hidden" name="slug" value={slug} />
      {errors.form && (
        <div className="gso-alert gso-alert--error" role="alert">
          <CircleX aria-hidden="true" />
          <div>
            <p className="gso-alert__title">Couldn&apos;t add your tip</p>
            <p className="gso-alert__body">{errors.form}</p>
          </div>
        </div>
      )}
      <div className="gso-field">
        <label className="gso-label" htmlFor="tip-body">Your tip</label>
        <textarea
          id="tip-body"
          name="body"
          className="gso-textarea"
          rows={3}
          defaultValue={state?.values.body ?? ''}
          minLength={TIP_LIMITS.bodyMin}
          maxLength={TIP_LIMITS.bodyMax}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? 'tip-body-help tip-body-error' : 'tip-body-help'}
        />
        <p id="tip-body-help" className="gso-help">
          Share general advice, such as when it clears. Don&apos;t post bid points or results. Tips are shown without your
          name.
        </p>
        {errors.body && <p id="tip-body-error" className="gso-error">{errors.body}</p>}
      </div>
      <div className="row">
        <button type="submit" className="gso-btn gso-btn--secondary" disabled={saving}>
          {saving ? 'Adding…' : 'Add tip'}
        </button>
      </div>
    </form>
  );
}
