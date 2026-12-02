'use client';
// The paste box on /events/shared. Works without JavaScript too.

import Link from 'next/link';
import { useActionState } from 'react';
import { shareEventsAction, type ShareState } from '@/lib/events/shared-actions.ts';
import { Alert } from './ui.tsx';

export function ShareEventsForm() {
  const [state, action, pending] = useActionState<ShareState, FormData>(shareEventsAction, {});
  return (
    <form action={action} className="app-stack">
      {state.errors && (
        <Alert variant="error" title="Nothing was saved">
          <ul className="app-list">
            {state.errors.slice(0, 20).map((e) => (
              <li key={e}>{e}</li>
            ))}
            {state.errors.length > 20 && <li>And {state.errors.length - 20} more.</li>}
          </ul>
        </Alert>
      )}
      {state.saved && (
        <Alert variant="success" title="Events saved">
          {state.saved.added} added, {state.saved.updated} updated.{' '}
          <Link href="/events" className="gso-link">
            See them on Events
          </Link>
        </Alert>
      )}
      <div className="gso-field">
        <label className="gso-label" htmlFor="json">
          Events (JSON)
        </label>
        <textarea
          id="json"
          name="json"
          className="gso-input"
          rows={16}
          defaultValue={state.json}
          spellCheck={false}
          aria-describedby="json-help"
          required
        />
        <p className="gso-help" id="json-help">
          A list like [{'{'} &quot;source&quot;: &quot;blast&quot;, &quot;externalId&quot;: &quot;…&quot;, &quot;title&quot;: &quot;…&quot;,
          &quot;startsAt&quot;: &quot;2027-01-06T09:30:00-08:00&quot;, … (optional: &quot;signupDeadline&quot;, same format) {'}'}]. Sharing the same list again updates the events
          instead of adding them twice.
        </p>
      </div>
      <div className="app-actions">
        <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? 'true' : undefined}>
          {pending ? 'Saving…' : 'Save events'}
        </button>
      </div>
    </form>
  );
}
