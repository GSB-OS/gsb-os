'use client';
// The create and edit form. Validation runs on the server (validation.js via
// the server action); field errors come back through useActionState and show
// under each field, per design-system/components/TextField.md. After a failed
// submit, focus moves to the alert at the top, which lists each field to fix
// as a link to it.

import Link from 'next/link';
import { useActionState, useEffect, useRef, type ReactNode } from 'react';
import { createEventAction, updateEventAction, type FormState } from '@/lib/events/actions.ts';
import { CATEGORIES, CATEGORY_LABELS, LIMITS } from '@/lib/events/validation.js';
import { Alert } from './ui.tsx';

export type EventFormValues = {
  title: string;
  description: string;
  category: string;
  groupId: string;
  location: string;
  startsAt: string;
  endsAt: string;
  capacity: string;
};

/** The fields in page order, with their labels, for the error summary. */
const FIELD_LABELS: [keyof EventFormValues, string][] = [
  ['title', 'Title'],
  ['category', 'Category'],
  ['groupId', 'Host group'],
  ['startsAt', 'Starts'],
  ['endsAt', 'Ends'],
  ['location', 'Location'],
  ['capacity', 'Capacity'],
  ['description', 'Description'],
];

type Props = {
  mode: 'create' | 'edit';
  eventId?: number;
  groups: { id: number; name: string }[];
  initial: EventFormValues;
  backHref: string;
  /** Help under Host group, e.g. for leaders: only the groups they lead are listed. */
  groupHelp?: string;
};

export function EventForm({ mode, eventId, groups, initial, backHref, groupHelp }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    mode === 'create' ? createEventAction : updateEventAction,
    {},
  );
  const values = { ...initial, ...state.values } as EventFormValues;
  const errors = state.errors ?? {};
  const label = mode === 'create' ? 'Create event' : 'Save changes';
  const pendingLabel = mode === 'create' ? 'Creating…' : 'Saving…';
  const failed = Boolean(state.message) || Object.keys(errors).length > 0;
  const summary = useRef<HTMLDivElement>(null);
  // A new failed submit (state is a new object each time): focus the summary.
  useEffect(() => {
    if (failed) summary.current?.focus();
  }, [state, failed]);
  const fieldErrors = FIELD_LABELS.filter(([name]) => errors[name]);

  return (
    <form action={formAction} className="app-form" noValidate>
      {eventId !== undefined && <input type="hidden" name="eventId" value={eventId} />}
      {failed && (
        <div ref={summary} tabIndex={-1}>
          <Alert variant="error" title={state.message ?? "The event wasn't saved"} block={fieldErrors.length > 0}>
            {!state.message && fieldErrors.length > 0 && (
              <>
                <p className="gso-alert__body">Fix these fields, then try again:</p>
                <ul className="app-error-list">
                  {fieldErrors.map(([name, fieldLabel]) => (
                    <li key={name}>
                      <a
                        href={`#${name}`}
                        className="gso-link"
                        onClick={(e) => {
                          e.preventDefault();
                          document.getElementById(name)?.focus();
                        }}
                      >
                        {fieldLabel}: {errors[name]}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Alert>
        </div>
      )}

      <Field id="title" label="Title" error={errors.title}>
        {(describedBy) => (
          <input
            id="title" name="title" className="gso-input" defaultValue={values.title} key={`title-${values.title}`}
            maxLength={LIMITS.titleMax} placeholder="e.g. Pickup soccer" aria-describedby={describedBy}
            aria-invalid={errors.title ? true : undefined}
          />
        )}
      </Field>

      <Field id="category" label="Category" error={errors.category}>
        {(describedBy) => (
          <select
            id="category" name="category" className="gso-select" defaultValue={values.category}
            key={`category-${values.category}`} aria-describedby={describedBy} aria-invalid={errors.category ? true : undefined}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field id="groupId" label="Host group" optional help={groupHelp} error={errors.groupId}>
        {(describedBy) => (
          <select
            id="groupId" name="groupId" className="gso-select" defaultValue={values.groupId}
            key={`group-${values.groupId}`} aria-describedby={describedBy} aria-invalid={errors.groupId ? true : undefined}
          >
            <option value="">None</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field id="startsAt" label="Starts" help="Pacific time." error={errors.startsAt}>
        {(describedBy) => (
          <input
            id="startsAt" name="startsAt" type="datetime-local" className="gso-input" defaultValue={values.startsAt}
            key={`starts-${values.startsAt}`} aria-describedby={describedBy} aria-invalid={errors.startsAt ? true : undefined}
          />
        )}
      </Field>

      <Field id="endsAt" label="Ends" help="Pacific time." error={errors.endsAt}>
        {(describedBy) => (
          <input
            id="endsAt" name="endsAt" type="datetime-local" className="gso-input" defaultValue={values.endsAt}
            key={`ends-${values.endsAt}`} aria-describedby={describedBy} aria-invalid={errors.endsAt ? true : undefined}
          />
        )}
      </Field>

      <Field id="location" label="Location" optional help="A campus room or venue name, not a home address." error={errors.location}>
        {(describedBy) => (
          <input
            id="location" name="location" className="gso-input" defaultValue={values.location}
            key={`location-${values.location}`} maxLength={LIMITS.locationMax}
            placeholder="e.g. Knight Management Center, room 102" aria-describedby={describedBy}
            aria-invalid={errors.location ? true : undefined}
          />
        )}
      </Field>

      <Field
        id="capacity" label="Capacity" optional
        help="Leave empty for no limit. Once it's full, students join a waitlist." error={errors.capacity}
      >
        {(describedBy) => (
          <input
            id="capacity" name="capacity" inputMode="numeric" className="gso-input app-tabular" defaultValue={values.capacity}
            key={`capacity-${values.capacity}`} placeholder="e.g. 40" aria-describedby={describedBy}
            aria-invalid={errors.capacity ? true : undefined}
          />
        )}
      </Field>

      <Field
        id="description" label="Description" optional
        help="What to expect and what to bring. Don't include phone numbers or home addresses." error={errors.description}
      >
        {(describedBy) => (
          <textarea
            id="description" name="description" className="gso-textarea" defaultValue={values.description}
            key={`description-${values.description}`} maxLength={LIMITS.descriptionMax} aria-describedby={describedBy}
            aria-invalid={errors.description ? true : undefined}
          />
        )}
      </Field>

      <div className="app-actions">
        <button
          type="submit"
          className="gso-btn gso-btn--primary"
          aria-disabled={pending ? true : undefined}
          onClick={(e) => {
            // Already saving: don't send the form twice.
            if (pending) e.preventDefault();
          }}
        >
          {pending ? pendingLabel : label}
        </button>
        <Link href={backHref} className="gso-btn gso-btn--secondary">
          {mode === 'create' ? 'Back to events' : 'Back to event'}
        </Link>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  optional,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  help?: string;
  error?: string;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const ids = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="gso-field">
      <label className="gso-label" htmlFor={id}>
        {label}
        {optional && <span className="gso-optional"> (optional)</span>}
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
