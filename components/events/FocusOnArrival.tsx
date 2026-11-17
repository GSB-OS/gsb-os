'use client';
// Moves keyboard and screen reader focus to its content once, when the page
// loads. Used for the notice an action redirects back to ("You're going"):
// an alert that is already on the page when it loads isn't reliably
// announced, and without this, focus is left at the top of the page, so the
// feedback is easy to miss.

import { useEffect, useRef, type ReactNode } from 'react';

export function FocusOnArrival({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} className={className}>
      {children}
    </div>
  );
}
