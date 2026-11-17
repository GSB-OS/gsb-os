'use client';
// A friendly fallback if anything under /announcements throws, so nobody sees a stack trace.

import { CircleX } from 'lucide-react';

export default function AnnouncementsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Announcements</h1>
        </div>
      </div>
      <div className="app-stack">
        <div className="gso-alert gso-alert--error" role="alert">
          <CircleX aria-hidden="true" />
          <div>
            <p className="gso-alert__title">Something went wrong on our side</p>
            <p className="gso-alert__body">Try again in a minute.</p>
          </div>
        </div>
        <p>
          <button type="button" className="gso-btn gso-btn--secondary" onClick={reset}>
            Try again
          </button>
        </p>
      </div>
    </div>
  );
}
