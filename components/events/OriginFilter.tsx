// Source filter for /events and the calendar: All / Group events / Stanford
// calendars. Three views of one list, so Tabs (design-system/components/Tabs.md)
// as links: the choice lives in the URL (?from=groups, ?from=stanford).

import Link from 'next/link';
import { ORIGINS, ORIGIN_LABELS, type Origin } from '@/lib/events/sources.js';

export function OriginFilter({
  selected,
  hrefFor,
}: {
  selected: Origin | null;
  hrefFor: (value: Origin | null) => string;
}) {
  const options: { value: Origin | null; label: string }[] = [
    { value: null, label: 'All' },
    ...ORIGINS.map((o) => ({ value: o, label: ORIGIN_LABELS[o] })),
  ];
  return (
    <nav aria-label="Filter by where events come from">
      <div className="gso-tabs">
        {options.map(({ value, label }) => (
          <Link key={label} href={hrefFor(value)} aria-current={value === selected ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
