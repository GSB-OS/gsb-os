'use client';
// The "Share an event" form: type the details and share, or first use
// "Autofill from an email" to read a downloaded email (.eml) or a calendar
// invite (.ics) into the form. With
// JavaScript the file is read here in the browser (lib/events/read-upload.js),
// so it's never uploaded; without it, the server reads it instead.

import Link from 'next/link';
import { useActionState, useState, type FormEvent } from 'react';
import { readUpload } from '@/lib/events/read-upload.js';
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
  // A file read here in the browser.
  const [local, setLocal] = useState<ShareFormState>({});
  const [readingHere, setReadingHere] = useState(false);
  // Whichever happened last: a file read (here or on the server) or a failed share.
  const read = (local.token ?? 0) >= (invite.token ?? 0) ? local : invite;
  const fromFile = (read.token ?? 0) >= (shared.token ?? 0);
  const state = fromFile ? read : shared;
  const v = (fromFile ? read.values : shared.values) ?? {};
  const errors = fromFile ? {} : (shared.errors ?? {});
  const dates = v.occurrences ? read.dates : undefined;

  async function readHere(e: FormEvent<HTMLFormElement>) {
    const file = (e.currentTarget.elements.namedItem('invite') as HTMLInputElement | null)?.files?.[0];
    if (!file) return; // Let the server say what's missing.
    e.preventDefault();
    if (file.size > 25_000_000) {
      setLocal({ token: Date.now(), inviteError: 'That file is too big. Download just the one email.' });
      return;
    }
    setReadingHere(true);
    try {
      const result = readUpload(file.name, await file.text(), { now: new Date() });
      setLocal('error' in result
        ? { token: Date.now(), inviteError: result.error }
        : { token: Date.now(), values: result.values, dates: result.dates, warnings: result.warnings });
    } catch {
      setLocal({ token: Date.now(), inviteError: "We couldn't read that file. Fill in the form by hand." });
    } finally {
      setReadingHere(false);
    }
  }

  return (
    <div className="app-stack">
      <section className="app-section" aria-labelledby="details-heading">
        <h2 id="details-heading" className="heading-2">
          Event details
        </h2>
        {/* A shortcut, so it's folded away: first on the page, testers thought the upload was required (user test, Dec 2). */}
        <details className="app-autofill">
          <summary>Autofill from an email (.eml) or calendar invite (.ics)</summary>
          <ul className="app-list body">
            <li>
              <strong>Any blast:</strong> in Gmail, open the email, click ⋮ (More) and choose “Download message”. Upload the .eml
              file. We fill in the title, who sent it, the link and a description, and guess the date and time for you to check.
            </li>
            <li>
              <strong>A calendar invite:</strong> upload the invite.ics attached to the invitation, or use “Add to calendar” →
              Apple or iCal on Partiful or Eventbrite. Dates come straight from the invite.
            </li>
          </ul>
          <p className="gso-help">The file is read in your browser. It isn’t uploaded or kept.</p>
          <form action={readAction} onSubmit={readHere} className="app-auth__form">
            {read.inviteError && <Alert variant="error" title={read.inviteError} />}
            <div className="gso-field">
              <label className="gso-label" htmlFor="invite">
                Email (.eml) or invite (.ics)
              </label>
              <input id="invite" name="invite" type="file" accept=".eml,.ics,message/rfc822,text/calendar" className="gso-input" />
            </div>
            <button type="submit" className="gso-btn gso-btn--secondary" aria-disabled={reading || readingHere ? 'true' : undefined}>
              {reading || readingHere ? 'Reading…' : 'Read file'}
            </button>
          </form>
        </details>
        {state.warnings?.map((w) => <Alert key={w} variant="info" title={w} />)}
        {shared.message && <Alert variant="error" title={shared.message} />}
        <form key={read.token ?? 0} action={shareAction} className="app-auth__form" noValidate>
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
          <Field
            id="signupDeadline"
            label="Sign-ups close (optional, Pacific time)"
            help="For trips and events that fill up, like Skiebel. Shown on the event’s card."
            error={errors.signupDeadline}
          >
            <input id="signupDeadline" name="signupDeadline" type="datetime-local" className="gso-input" defaultValue={v.signupDeadline} aria-describedby={described('signupDeadline', 'help', errors.signupDeadline)} />
          </Field>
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
