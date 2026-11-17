// Small shared pieces for the Rideshare pages. Alert and PageHeader come from
// the Events ones (components/events/ui.tsx) so both modules show them the
// same way; only what needs Rideshare wording lives here.

import { Lock } from 'lucide-react';

export { Alert, PageHeader } from '@/components/events/ui.tsx';

/** Shown when nobody is signed in. */
export function SignedOut() {
  return (
    <div className="gso-empty">
      <Lock aria-hidden="true" />
      <h2 className="gso-empty__title">Sign in to see rides</h2>
      <p className="gso-empty__body">Rides are only shown to signed-in Stanford students.</p>
    </div>
  );
}
