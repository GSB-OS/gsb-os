'use client';
// The post and edit form. Validation runs on the server (rules.ts through the
// server action). Field errors come back through useActionState and show
// under each field, with what the student typed kept, per
// design-system/components/TextField.md.

import Link from 'next/link';
import { useActionState, type ReactNode } from 'react';
import { createAnnouncementAction, updateAnnouncementAction, type FormState } from '@/lib/announcements/actions.ts';
import { LIMITS } from '@/lib/announcements/rules.ts';
import { Alert } from './ui.tsx';

export type AnnouncementFormValues = { groupId: string; title: string; body: string; pinned: boolean };

type Props =
  | { mode: 'create'; groups: { id: number; name: string }[]; initial: AnnouncementFormValues; backHref: string }
  | { mode: 'edit'; announcementId: number; groupName: string; initial: AnnouncementFormValues; backHref: string };

export function AnnouncementForm(props: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    props.mode === 'create' ? createAnnouncementAction : updateAnnouncementAction,
    {},
  );
  const typed = state.values;
  const values: AnnouncementFormValues = typed
    ? { groupId: typed.groupId ?? props.initial.groupId, title: typed.title ?? '', body: typed.body ?? '', pinned: typed.pinned === 'on' }
    : props.initial;
  const errors = state.errors ?? {};
  const label = props.mode === 'create' ? 'Post announcement' : 'Save changes';
  const pendingLabel = props.mode === 'create' ? 'Posting…' : 'Saving…';
  // Remount the fields when the server sends values back, so they show what was typed.
  const k = typed ? JSON.stringify(typed) : 'initial';

  return (
    <form action={formAction} className="app-form" noValidate>
      {props.mode === 'edit' && <input type="hidden" name="announcementId" value={props.announcementId} />}
      {(state.message || Object.keys(errors).length > 0) && (
        <Alert variant="error" title={state.message ?? "The announcement wasn't saved"}>
          {!state.message && 'Fix the fields marked below, then try again.'}
        </Alert>
      )}

      {props.mode === 'create' ? (
        <Field id="groupId" label="Group" help="Students who follow this group see it in their feed." error={errors.groupId}>
          {(describedBy) => (
            <select
              id="groupId" name="groupId" className="gso-select" defaultValue={values.groupId} key={`group-${k}`}
              aria-describedby={describedBy} aria-invalid={errors.groupId ? true : undefined}
            >
              <option value="" disabled>
                Choose a group
              </option>
              {props.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <div className="gso-field">
          <p className="gso-label">Group</p>
          <p>{props.groupName}</p>
          <p className="gso-help">To post for another group, delete this announcement and post it again.</p>
        </div>
      )}

      <Field id="title" label="Title" error={errors.title}>
        {(describedBy) => (
          <input
            id="title" name="title" className="gso-input" defaultValue={values.title} key={`title-${k}`}
            maxLength={LIMITS.titleMax} placeholder="e.g. Coffee chats with MBA2s next week"
            aria-describedby={describedBy} aria-invalid={errors.title ? true : undefined}
          />
        )}
      </Field>

      <Field
        id="body" label="Announcement" error={errors.body}
        help={`Up to ${LIMITS.bodyMax.toLocaleString('en-US')} characters. Don't include phone numbers or home addresses.`}
      >
        {(describedBy) => (
          <textarea
            id="body" name="body" className="gso-textarea" defaultValue={values.body} key={`body-${k}`} rows={8}
            maxLength={LIMITS.bodyMax} aria-describedby={describedBy} aria-invalid={errors.body ? true : undefined}
          />
        )}
      </Field>

      <div className="gso-field">
        <label className="app-check" htmlFor="pinned">
          <input id="pinned" name="pinned" type="checkbox" defaultChecked={values.pinned} key={`pinned-${k}`} aria-describedby="pinned-help" />
          Pin to the top
        </label>
        <p className="gso-help" id="pinned-help">
          Pinned announcements show first in the feed until you unpin them.
        </p>
      </div>

      <div className="app-actions">
        <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? true : undefined}>
          {pending ? pendingLabel : label}
        </button>
        <Link href={props.backHref} className="gso-btn gso-btn--secondary">
          {props.mode === 'create' ? 'Back to announcements' : 'Back to announcement'}
        </Link>
      </div>
    </form>
  );
}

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
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const ids = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="gso-field">
      <label className="gso-label" htmlFor={id}>
        {label}
      </label>
      {children(ids)}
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
