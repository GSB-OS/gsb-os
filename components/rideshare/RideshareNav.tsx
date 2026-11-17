// Links between the Rideshare pages, in the same style as the Events section
// links (text links, not Tabs).

import Link from 'next/link';

const PAGES = [
  { key: 'list', href: '/rideshare', label: 'Upcoming rides' },
  { key: 'mine', href: '/rideshare/mine', label: 'My rides' },
] as const;

export function RideshareNav({ current }: { current: (typeof PAGES)[number]['key'] }) {
  return (
    <nav aria-label="Rideshare pages" className="app-subnav">
      {PAGES.map((p) =>
        p.key === current ? (
          <span key={p.key} aria-current="page" className="app-subnav__current">
            {p.label}
          </span>
        ) : (
          <Link key={p.key} href={p.href} className="gso-link">
            {p.label}
          </Link>
        ),
      )}
    </nav>
  );
}
