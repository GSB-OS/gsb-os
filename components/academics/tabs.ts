// Keyboard support for the Academics tab rows (the catalog's categories and
// the planner's week view), following the WAI-ARIA tabs pattern: only the
// selected tab is in the Tab order, and the arrow keys, Home and End move to
// another tab and select it.

import type { KeyboardEvent } from 'react';

export function onTabKeyDown<T>(e: KeyboardEvent<HTMLElement>, options: readonly T[], current: T, select: (value: T) => void) {
  const n = options.length;
  const i = options.indexOf(current);
  const next =
    e.key === 'ArrowRight' ? (i + 1) % n
    : e.key === 'ArrowLeft' ? (i - 1 + n) % n
    : e.key === 'Home' ? 0
    : e.key === 'End' ? n - 1
    : -1;
  if (next === -1) return;
  e.preventDefault();
  select(options[next]);
  const tabs = e.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLElement>('[role="tab"]');
  tabs?.[next]?.focus();
}
