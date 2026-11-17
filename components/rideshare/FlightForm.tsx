'use client';
// A rider's own flight on an airport ride. Clearly optional, and only the
// rider and the person who posted the ride ever see it (security audit SA-20).
// Leaving both fields empty and saving removes it.

import { useActionState } from 'react';
import { saveFlightAction, type FlightFormState } from '@/lib/rideshare/actions.ts';
import { Alert } from './ui.tsx';

export function FlightForm({ rideId, flight }: { rideId: number; flight: { number: string; date: string } | null }) {
  const [state, formAction, pending] = useActionState<FlightFormState, FormData>(saveFlightAction, {});
  const values = state.values ?? { flightNumber: flight ? spaced(flight.number) : '', flightDate: flight?.date ?? '' };
  const errors = state.errors ?? {};
  return (
    <form action={formAction} className="app-section" noValidate aria-labelledby="your-flight">
      <h2 id="your-flight" className="heading-3">
        Your flight <span className="gso-optional">(optional)</span>
      </h2>
      <p className="gso-help">
        Helps the group plan around delays. Only you and the person who posted this ride can see it, not the other riders.
      </p>
      {state.message && <Alert variant="error" title={state.message} />}
      <input type="hidden" name="rideId" value={rideId} />
      <div className="gso-field">
        <label className="gso-label" htmlFor="flightNumber">
          Flight number
        </label>
        <input
          id="flightNumber" name="flightNumber" className="gso-input" defaultValue={values.flightNumber}
          key={`n-${values.flightNumber}`} placeholder="e.g. UA 123" autoComplete="off"
          aria-describedby={errors.flightNumber ? 'flightNumber-error' : undefined}
          aria-invalid={errors.flightNumber ? true : undefined}
        />
        {errors.flightNumber && (
          <p className="gso-error" id="flightNumber-error">
            {errors.flightNumber}
          </p>
        )}
      </div>
      <div className="gso-field">
        <label className="gso-label" htmlFor="flightDate">
          Flight date
        </label>
        <input
          id="flightDate" name="flightDate" type="date" className="gso-input" defaultValue={values.flightDate}
          key={`d-${values.flightDate}`}
          aria-describedby={['flightDate-help', errors.flightDate && 'flightDate-error'].filter(Boolean).join(' ')}
          aria-invalid={errors.flightDate ? true : undefined}
        />
        <p className="gso-help" id="flightDate-help">
          Leave empty to use the ride&apos;s date.
        </p>
        {errors.flightDate && (
          <p className="gso-error" id="flightDate-error">
            {errors.flightDate}
          </p>
        )}
      </div>
      <div className="app-actions">
        <button type="submit" className="gso-btn gso-btn--secondary" aria-disabled={pending ? true : undefined}>
          {pending ? 'Saving…' : 'Save flight'}
        </button>
      </div>
    </form>
  );
}

/** "UA123" → "UA 123" for display. */
function spaced(n: string): string {
  return n.replace(/^([A-Z0-9]{2})(\d)/, '$1 $2');
}
