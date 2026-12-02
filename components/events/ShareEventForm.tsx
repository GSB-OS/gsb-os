'use client';
// The "Share an event" form: optionally read a calendar invite first, then
// check the details and share. Both steps work without JavaScript too.

import Link from 'next/link';
import { useActionState } from 'react';
import { readInviteAction, shareEventAction, type ShareFormState } from '@/lib/events/share-actions.ts';
import { CATEGORIES, CATEGORY_LABELS } from '@/lib/events/validation.js';
import { Alert } from './ui.tsx';

function Field({ id, label, error, help, children }: { id: string; label: string; error?: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="gso-field">
      <label className="gso-label" htmlFor={id}>
        {label}
      </label>
      {children}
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

const described = (id: string, help?: string, error?: string) =>
  [help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

export function ShareEventForm() {
  const [invite, readAction, reading] = useActionState<ShareFormState, FormData>(readInviteAction, {});
  const [shared, shareAction, sharing] = useActionState<ShareFormState, FormData>(shareEventAction, {});
  // After a failed share, show what was typed; otherwise what the invite said.
  const fromInvite = (invite.token ?? 0) >= (shared.token ?? 0);
  const state = fromInvite ? invite : shared;
  const v = (fromInvite ? invite.values : shared.values) ?? {};
  const errors = fromInvite ? {} : (shared.errors ?? {});
  const dates = v.occurrences ? invite.dates : undefined;

  return (
    <div className="app-stack">
      <section className="app-section" aria-labelledby="from-invite">
        <h2 id="from-invite" className="heading-2">
          From a calendar invite (optional)
        </h2>
        <p className="body">
          We fill in the form from an .ics file. In Gmail, a Google Calendar invitation has invite.ics attached at the
          bottom. On Partiful, Eventbrite and most event pages, “Add to calendar” → Apple or iCal downloads one.
        </p>
        <form action={readAction} className="app-auth__form">
          {invite.inviteError && <Alert variant="error" title={invite.inviteError} />}
          <div className="gso-field">
            <label className="gso-label" htmlFor="invite">
              Invite file (.ics)
            </label>
            <input id="invite" name="invite" type="file" accept=".ics,text/calendar" className="gso-input" />
          </div>
          <button type="submit" className="gso-btn gso-btn--secondary" aria-disabled={reading ? 'true' : undefined}>
            {reading ? 'Reading…' : 'Read invite'}
          </button>
        </form>
      </section>

      <section className="app-section" aria-labelledby="details-heading">
        <h2 id="details-heading" className="heading-2">
          Event details
        </h2>
        {state.warnings?.map((w) => <Alert key={w} variant="info" title={w} />)}
        {shared.message && <Alert variant="error" title={shared.message} />}
        <form key={invite.token ?? 0} action={shareAction} className="app-auth__form" noValidate>
          <input type="hidden" name="occurrences" value={v.occurrences ?? ''} />
          <input type="hidden" name="uid" value={v.uid ?? ''} />
          <Field id="source" label="Where did you see it?" error={errors.source}>
            <select id="source" name="source" className="gso-input" defaultValue={v.source || 'blast'} aria-describedby={described('source', undefined, errors.source)}>
              <option value="blast">An MBA blast email</option>
              <option value="careerhub">CareerHub</option>
              <option value="other">Somewhere else (Partiful, a club page, a poster…)</option>
            </select>
          </Field>
          <Field id="title" label="Title" error={errors.title}>
            <input id="title" name="title" className="gso-input" defaultValue={v.title} maxLength={120} aria-describedby={described('title', undefined, errors.title)} />
          </Field>
          <Field id="postedBy" label="Posted by" help="The club, company or person behind the event." error={errors.postedBy}>
            <input id="postedBy" name="postedBy" className="gso-input" defaultValue={v.postedBy} maxLength={120} aria-describedby={described('postedBy', 'help', errors.postedBy)} />
          </Field>
          <Field id="category" label="Category" error={errors.category}>
            <select id="category" name="category" className="gso-input" defaultValue={v.category ?? ''} aria-describedby={described('category', undefined, errors.category)}>
              <option value="" disabled>
                Choose a category
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          {dates ? (
            <div className="gso-field">
              <p className="gso-label">Dates</p>
              <p className="gso-help">This invite repeats. Each of these dates becomes its own event:</p>
              <ul className="app-list body">
                {dates.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              {errors.startsAt && <p className="gso-error">{errors.startsAt}</p>}
            </div>
          ) : (
            <>
              <Field id="startsAt" label="Starts (Pacific time)" error={errors.startsAt}>
                <input id="startsAt" name="startsAt" type="datetime-local" className="gso-input" defaultValue={v.startsAt} aria-describedby={described('startsAt', undefined, errors.startsAt)} />
              </Field>
              <Field id="endsAt" label="Ends (Pacific time)" error={errors.endsAt}>
                <input id="endsAt" name="endsAt" type="datetime-local" className="gso-input" defaultValue={v.endsAt} aria-describedby={described('endsAt', undefined, errors.endsAt)} />
              </Field>
            </>
          )}
          <Field id="location" label="Location (optional)" error={errors.location}>
            <input id="location" name="location" className="gso-input" defaultValue={v.location} maxLength={200} aria-describedby={described('location', undefined, errors.location)} />
          </Field>
          <Field id="url" label="Link for details or sign-up (optional, except for CareerHub)" help="For example the RSVP, Eventbrite or CareerHub page. It must start with https://." error={errors.url}>
            <input id="url" name="url" type="url" className="gso-input" defaultValue={v.url} aria-describedby={described('url', 'help', errors.url)} />
          </Field>
          <Field id="description" label="Description (optional)" help="A sentence or two. Leave out phone numbers and anything private." error={errors.description}>
            <textarea id="description" name="description" className="gso-input" rows={4} maxLength={1000} defaultValue={v.description} aria-describedby={described('description', 'help', errors.description)} />
          </Field>
          <div className="app-actions">
            <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={sharing ? 'true' : undefined}>
              {sharing ? 'Sharing…' : 'Share event'}
            </button>
            <Link href="/events" className="gso-btn gso-btn--ghost">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
