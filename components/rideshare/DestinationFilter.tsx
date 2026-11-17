// Destination filter for /rideshare. Seven options is more than Tabs allows
// (two to four), so, like the Events category filter, these are link buttons:
// the selected one is secondary with aria-current, the rest ghost. The choice
// lives in the URL (?to=sfo).

import Link from 'next/link';
import { DESTINATION_FILTERS, type DestinationKey } from '@/lib/rideshare/trips.js';

export function DestinationFilter({ selected }: { selected: DestinationKey | null }) {
  const options: { key: DestinationKey | null; label: string }[] = [{ key: null, label: 'All' }, ...DESTINATION_FILTERS];
  return (
    <nav aria-label="Filter by destination" className="app-filter">
      {options.map(({ key, label }) => {
        const current = key === selected;
        return (
          <Link
            key={label}
            href={key ? `/rideshare?to=${key}` : '/rideshare'}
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
