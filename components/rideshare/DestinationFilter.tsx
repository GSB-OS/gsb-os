// Destination filter for /rideshare. Seven options is more than Tabs allows
// (two to four), so, like the Events category filter, these are link buttons:
// the selected one is secondary with aria-current, the rest ghost. The choice
// lives in the URL (?to=sfo).
//
// Each destination has a Lucide icon before its label (a plane for the
// airports, a bridge for San Francisco, a kayak for Tahoe), because user
// testers didn't recognize SFO, SJC and OAK as airports
// (docs/user-tests/rideshare/). The label still carries the meaning; the icon
// is decorative (design-system/README.md, "Iconography").

import Link from 'next/link';
import { Bridge, Kayak, MapPin, Plane, type LucideIcon } from 'lucide-react';
import { DESTINATION_FILTERS, type DestinationKey } from '@/lib/rideshare/trips.js';

const ICONS: Record<DestinationKey, LucideIcon> = {
  sfo: Plane,
  sjc: Plane,
  oak: Plane,
  sf: Bridge,
  tahoe: Kayak,
  other: MapPin,
};

export function DestinationFilter({ selected }: { selected: DestinationKey | null }) {
  const options: { key: DestinationKey | null; label: string }[] = [{ key: null, label: 'All' }, ...DESTINATION_FILTERS];
  return (
    <nav aria-label="Filter by destination" className="app-filter">
      {options.map(({ key, label }) => {
        const current = key === selected;
        const Icon = key ? ICONS[key] : null;
        return (
          <Link
            key={label}
            href={key ? `/rideshare?to=${key}` : '/rideshare'}
            className={`gso-btn ${current ? 'gso-btn--secondary' : 'gso-btn--ghost'}`}
            aria-current={current ? 'page' : undefined}
          >
            {Icon && <Icon aria-hidden="true" strokeWidth={1.5} />}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
