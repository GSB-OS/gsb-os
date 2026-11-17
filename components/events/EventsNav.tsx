// Links between the Events pages: the upcoming list, the calendar and My
// events. Text links (not Tabs, which are for views of one list).

import Link from 'next/link';

const PAGES = [
  { key: 'list', href: '/events', label: 'Upcoming events' },
  { key: 'calendar', href: '/events/calendar', label: 'Calendar' },
  { key: 'mine', href: '/events/mine', label: 'My events' },
] as const;

export function EventsNav({ current }: { current: (typeof PAGES)[number]['key'] }) {
  return (
    <nav aria-label="Events pages" className="app-subnav">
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
