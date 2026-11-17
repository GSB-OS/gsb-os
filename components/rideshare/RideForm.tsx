'use client';
// The "Post a ride" form. Validation runs on the server (validation.js via
// the server action); field errors come back through useActionState and show
// under each field, per design-system/components/TextField.md, the same way
// as the Events form.
//
// "Join one instead?": on submit, if open rides to the same place leave
// around the same time, nothing is saved yet and they're shown above the
// form, with "Post my ride anyway" to go ahead.

import Link from 'next/link';
import { useActionState, type ReactNode } from 'react';
import { createRideAction, type RideFormState } from '@/lib/rideshare/actions.ts';
import { DESTINATION_PRESETS, LIMITS } from '@/lib/rideshare/validation.js';
import { Alert } from './ui.tsx';
import { RideCard } from './RideCard.tsx';
import styles from './rideshare.module.css';

const EMPTY: Record<string, string> = {
  destination: '', originArea: 'GSB campus', departAt: '', flexMinutes: '', maxPeople: String(LIMITS.peopleDefault),
  transport: '', estTotalFare: '', notes: '', airport: '', direction: '',
};

export function RideForm() {
  const [state, formAction, pending] = useActionState<RideFormState, FormData>(createRideAction, {});
  const values = { ...EMPTY, ...state.values };
  const errors = state.errors ?? {};
  const hasErrors = Object.keys(errors).length > 0;
  /** Inputs remount when the server sends values back, so defaultValue shows them. */
  const k = (name: string) => `${name}-${values[name]}`;
  const err = (name: keyof typeof errors) => (errors[name] ? true : undefined);

  return (
    <form action={formAction} className="app-form" noValidate>
      {(state.message || hasErrors) && (
        <Alert variant="error" title={state.message ?? "Your ride wasn't posted"}>
          {!state.message && 'Fix the fields marked below, then try again.'}
        </Alert>
      )}

      {state.similar && state.similar.length > 0 && (
        <section className="app-panel" aria-labelledby="similar" role="status">
          <div className="app-section">
            <h2 id="similar" className="heading-3">
              Join one instead?
            </h2>
            <p>
              {state.similar.length === 1 ? 'A ride' : `${state.similar.length} rides`} to the same place{' '}
              {state.similar.length === 1 ? 'leaves' : 'leave'} around then. Joining one fills a seat instead of
              paying for a second car. Your ride hasn&apos;t been posted yet.
            </p>
          </div>
          <div className="gso-grid">
            {state.similar.map((ride) => (
              <RideCard key={ride.id} ride={ride} />
            ))}
          </div>
          <div className="app-actions">
            <button type="submit" name="postAnyway" value="1" className="gso-btn gso-btn--secondary" aria-disabled={pending ? true : undefined}>
              {pending ? 'Posting…' : 'Post my ride anyway'}
            </button>
          </div>
        </section>
      )}

      <Field id="destination" label="Destination" error={errors.destination}
        help="An airport or a general place, like San Francisco or Tahoe. No street addresses.">
        {(d) => (
          <>
            <input id="destination" name="destination" className="gso-input" list="destination-presets" autoComplete="off"
              defaultValue={values.destination} key={k('destination')} maxLength={LIMITS.placeMax}
              placeholder="e.g. SFO" aria-describedby={d} aria-invalid={err('destination')} />
            <datalist id="destination-presets">
              {DESTINATION_PRESETS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </>
        )}
      </Field>

      <Field id="originArea" label="Leaving from" error={errors.originArea}
        help="A general area, like GSB campus or Escondido Village.">
        {(d) => (
          <input id="originArea" name="originArea" className="gso-input" defaultValue={values.originArea} key={k('originArea')}
            maxLength={LIMITS.placeMax} aria-describedby={d} aria-invalid={err('originArea')} />
        )}
      </Field>

      <Field id="departAt" label="Date and time" help="Pacific time." error={errors.departAt}>
        {(d) => (
          <input id="departAt" name="departAt" type="datetime-local" className="gso-input" defaultValue={values.departAt}
            key={k('departAt')} aria-describedby={d} aria-invalid={err('departAt')} />
        )}
      </Field>

      <Field id="flexMinutes" label="Flexibility" optional error={errors.flexMinutes}
        help="How much earlier or later you could leave. Helps others match with you.">
        {(d) => (
          <select id="flexMinutes" name="flexMinutes" className="gso-select" defaultValue={values.flexMinutes} key={k('flexMinutes')}
            aria-describedby={d} aria-invalid={err('flexMinutes')}>
            <option value="">Exact time</option>
            <option value="15">±15 min</option>
            <option value="30">±30 min</option>
            <option value="60">±60 min</option>
            <option value="120">±2 hours</option>
          </select>
        )}
      </Field>

      <Field id="maxPeople" label="Group size" help="Including you." error={errors.maxPeople}>
        {(d) => (
          <select id="maxPeople" name="maxPeople" className="gso-select" defaultValue={values.maxPeople} key={k('maxPeople')}
            aria-describedby={d} aria-invalid={err('maxPeople')}>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} people
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field id="transport" label="How you're going" optional error={errors.transport}>
        {(d) => (
          <select id="transport" name="transport" className="gso-select" defaultValue={values.transport} key={k('transport')}
            aria-describedby={d} aria-invalid={err('transport')}>
            <option value="">Not decided</option>
            <option value="rideshare">Uber or Lyft</option>
            <option value="own_car">My own car</option>
          </select>
        )}
      </Field>

      <fieldset className={styles.fieldset}>
        <legend className="gso-label">
          Airport ride <span className="gso-optional">(optional)</span>
        </legend>
        <p className="gso-help" id="airport-help">
          Choose both for a ride to or from an airport. Riders can then add their flight.
        </p>
        <Field id="airport" label="Airport" error={errors.airport}>
          {(d) => (
            <select id="airport" name="airport" className="gso-select" defaultValue={values.airport} key={k('airport')}
              aria-describedby={['airport-help', d].filter(Boolean).join(' ')} aria-invalid={err('airport')}>
              <option value="">Not an airport ride</option>
              <option value="SFO">SFO</option>
              <option value="SJC">SJC</option>
              <option value="OAK">OAK</option>
            </select>
          )}
        </Field>
        <Field id="direction" label="Direction" error={errors.direction}>
          {(d) => (
            <select id="direction" name="direction" className="gso-select" defaultValue={values.direction} key={k('direction')}
              aria-describedby={d} aria-invalid={err('direction')}>
              <option value="">Choose one</option>
              <option value="to_airport">To the airport</option>
              <option value="from_airport">From the airport</option>
            </select>
          )}
        </Field>
      </fieldset>

      <Field id="estTotalFare" label="Estimated total fare" optional error={errors.estTotalFare}
        help="In dollars. We show each person's share. Settle up among yourselves, outside GSB OS.">
        {(d) => (
          <input id="estTotalFare" name="estTotalFare" inputMode="decimal" className="gso-input app-tabular"
            defaultValue={values.estTotalFare} key={k('estTotalFare')} placeholder="e.g. 80" aria-describedby={d}
            aria-invalid={err('estTotalFare')} />
        )}
      </Field>

      <Field id="notes" label="Notes" optional error={errors.notes}
        help="Luggage, where to meet, anything riders should know. No phone numbers, addresses or Venmo.">
        {(d) => (
          <textarea id="notes" name="notes" className="gso-textarea" defaultValue={values.notes} key={k('notes')}
            maxLength={LIMITS.notesMax} placeholder="e.g. Booking an Uber XL, so bags are fine." aria-describedby={d}
            aria-invalid={err('notes')} />
        )}
      </Field>

      <div className="app-actions">
        <button type="submit" className="gso-btn gso-btn--primary" aria-disabled={pending ? true : undefined}>
          {pending ? 'Posting…' : 'Post ride'}
        </button>
        <Link href="/rideshare" className="gso-btn gso-btn--secondary">
          Back to rides
        </Link>
      </div>
    </form>
  );
}

function Field({
  id, label, optional, help, error, children,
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
