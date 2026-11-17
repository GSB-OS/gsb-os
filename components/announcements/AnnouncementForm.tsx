'use client';
// Post or edit an announcement: group, title, text. Field errors sit under
// each field (design-system/components/TextField.md) and the form keeps what
// was typed after a failed submit.

import Link from 'next/link';
import { useActionState } from 'react';
import { CircleX } from 'lucide-react';
import { createAnnouncementAction, updateAnnouncementAction, type FormState } from '@/lib/announcements/actions.ts';
import { BODY_MAX, TITLE_MAX } from '@/lib/announcements/rules.js';
import type { GroupWithSlug } from '@/lib/announcements/foundation.ts';

type Values = { groupId: string; title: string; body: string };

function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: (describedBy: string | undefined) => React.ReactNode;
}) {
  const describedBy = [help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="gso-field">
      <label className="gso-label" htmlFor={id}>
        {label}
      </label>
      {children(describedBy)}
      {help && (
        <p className="gso-help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="gso-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function AnnouncementForm({
  mode,
  id,
  groups,
  initial,
}: {
  mode: 'create' | 'edit';
  id?: number;
  groups: GroupWithSlug[];
  initial: Values;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    mode === 'create' ? createAnnouncementAction : updateAnnouncementAction,
    {},
  );
  const v = { ...initial, ...state.values };
  const e = state.errors ?? {};
  return (
    <form action={action} className="app-form" noValidate>
      {state.message && (
        <div className="gso-alert gso-alert--error" role="alert">
          <CircleX aria-hidden="true" />
          <div>
            <p className="gso-alert__title">{mode === 'create' ? "Couldn't post the announcement" : "Couldn't save your changes"}</p>
            <p className="gso-alert__body">{state.message}</p>
          </div>
        </div>
      )}
      {id !== undefined && <input type="hidden" name="id" value={id} />}
      <Field id="groupId" label="Group" error={e.groupId}>
        {(describedBy) => (
          <select
            id="groupId"
            name="groupId"
            className="gso-select"
            defaultValue={v.groupId}
            required
            aria-invalid={e.groupId ? 'true' : undefined}
            aria-describedby={describedBy}
          >
            <option value="">Choose a group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="title" label="Title" help={`Up to ${TITLE_MAX} characters.`} error={e.title}>
        {(describedBy) => (
          <input
            id="title"
            name="title"
            className="gso-input"
            defaultValue={v.title}
            maxLength={TITLE_MAX}
            required
            aria-invalid={e.title ? 'true' : undefined}
            aria-describedby={describedBy}
          />
        )}
      </Field>
      <Field id="body" label="Announcement" help={`Up to ${BODY_MAX.toLocaleString('en-US')} characters. Line breaks are kept.`} error={e.body}>
        {(describedBy) => (
          <textarea
            id="body"
            name="body"
            className="gso-textarea"
            rows={8}
            defaultValue={v.body}
            maxLength={BODY_MAX}
            required
            aria-invalid={e.body ? 'true' : undefined}
            aria-describedby={describedBy}
          />
        )}
      </Field>
      <div className="app-form__actions">
        <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? 'true' : undefined}>
          {mode === 'create' ? (pending ? 'Posting…' : 'Post announcement') : pending ? 'Saving…' : 'Save changes'}
        </button>
        <Link href="/announcements" className="gso-btn gso-btn--ghost">
          Cancel
        </Link>
      </div>
    </form>
  );
}
