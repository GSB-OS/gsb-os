// Category filter for /events and the calendar. Five options is more than Tabs allows (two
// to four), so these are link buttons; the selected one is the secondary
// button with aria-current, the rest are ghost. The choice lives in the URL
// (?category=sports).

import Link from 'next/link';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '@/lib/events/validation.js';

export function CategoryFilter({
  selected,
  hrefFor = (value) => (value ? `/events?category=${value}` : '/events'),
}: {
  selected: Category | null;
  /** The link for each option; defaults to /events?category=. */
  hrefFor?: (value: Category | null) => string;
}) {
  const options: { value: Category | null; label: string }[] = [
    { value: null, label: 'All' },
    ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
  ];
  return (
    <nav aria-label="Filter by category" className="app-filter">
      {options.map(({ value, label }) => {
        const current = value === selected;
        return (
          <Link
            key={label}
            href={hrefFor(value)}
            className={`gso-btn ${current ? 'gso-btn--secondary' : 'gso-btn--ghost'}`}
            aria-current={current ? 'page' : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
