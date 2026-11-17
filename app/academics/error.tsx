'use client';
// Friendly fallback if anything under /academics throws: never a stack trace.

import { CircleX } from 'lucide-react';

export default function AcademicsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Academics</h1>
        </div>
      </div>
      <div className="gso-alert gso-alert--error" role="alert">
        <CircleX aria-hidden="true" />
        <div>
          <p className="gso-alert__title">Something went wrong on our side</p>
          <p className="gso-alert__body">Try again in a minute.</p>
        </div>
      </div>
      <p style={{ marginTop: 'var(--space-4)' }}>
        <button type="button" className="gso-btn gso-btn--secondary" onClick={reset}>
          Try again
        </button>
      </p>
    </>
  );
}
