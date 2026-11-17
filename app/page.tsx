// /: the home dashboard (Yerbatyr). Today's events, the three latest
// announcements (from followed groups first) and quick links to every module.
// Each section loads on its own, so one failing doesn't blank the page.
// Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays, Car, GraduationCap, Megaphone, ShoppingBag } from 'lucide-react';
import { requireUser } from '@/lib/auth/index.ts';
import { getDb } from '@/lib/db/db.ts';
import { getUpcomingEvents, type EventListItem } from '@/lib/events/queries.ts';
import { pacificDateKey } from '@/lib/events/calendar.js';
import { latestForHome, type Announcement } from '@/lib/announcements/queries.ts';
import { canEdit } from '@/lib/announcements/rules.js';
import { EventCard } from '@/components/events/EventCard.tsx';
import { AnnouncementCard } from '@/components/announcements/AnnouncementCard.tsx';
import { LoadError } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

const QUICK_LINKS = [
  { href: '/academics', label: 'Academics', body: 'Course catalog, reviews and bidding tips', Icon: GraduationCap },
  { href: '/events', label: 'Events', body: 'Sign up for academic, social and sports events', Icon: CalendarDays },
  { href: '/marketplace', label: 'Marketplace', body: 'Buy and sell with other students', Icon: ShoppingBag },
  { href: '/rideshare', label: 'Rideshare', body: 'Share rides to the airport and Tahoe', Icon: Car },
  { href: '/announcements/groups', label: 'Groups', body: 'Follow clubs to see their announcements first', Icon: Megaphone },
] as const;

async function safely<T>(what: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.error(`Loading ${what} for home failed:`, (e as Error).message);
    return null;
  }
}

export default async function HomePage() {
  const user = await requireUser('/');
  const db = await getDb();
  const now = new Date();
  const [events, latest] = await Promise.all([
    safely('events', () => getUpcomingEvents(db, { now })),
    safely('announcements', () => latestForHome(db, user.id)),
  ]);
  const todayKey = pacificDateKey(now);
  const today = events?.filter((e) => pacificDateKey(e.startsAt) === todayKey) ?? [];
  const next = events?.filter((e) => pacificDateKey(e.startsAt) !== todayKey).slice(0, 3) ?? [];
  const firstName = user.name.trim().split(/\s+/)[0];

  return (
    <div className="gso-container app-stack app-home">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Hi, {firstName}</h1>
          <p className="gso-pagehead__lede">Here's what's happening at the GSB.</p>
        </div>
      </div>

      <section aria-labelledby="today-heading" className="app-stack app-stack--tight">
        <div className="app-home__head">
          <h2 id="today-heading" className="heading-2">
            Today
          </h2>
          <Link href="/events" className="gso-link">
            All events
          </Link>
        </div>
        {events === null && <LoadError what="today's events" />}
        {events !== null && today.length > 0 && <EventGrid events={today} />}
        {events !== null && today.length === 0 && (
          <>
            <p className="body app-home__note">Nothing on today.{next.length > 0 ? ' Coming up this week:' : ''}</p>
            {next.length > 0 && <EventGrid events={next} />}
          </>
        )}
      </section>

      <section aria-labelledby="announcements-heading" className="app-stack app-stack--tight">
        <div className="app-home__head">
          <h2 id="announcements-heading" className="heading-2">
            Latest announcements
          </h2>
          <Link href={latest?.fromFollowed ? '/announcements?view=following' : '/announcements'} className="gso-link">
            All announcements
          </Link>
        </div>
        {latest === null && <LoadError what="announcements" />}
        {latest !== null && !latest.fromFollowed && latest.items.length > 0 && (
          <p className="body app-home__note">
            From every group. <Link href="/announcements/groups" className="gso-link">Follow groups</Link> to see theirs first.
          </p>
        )}
        {latest !== null && latest.items.length === 0 && <p className="body app-home__note">No announcements yet.</p>}
        {latest !== null && latest.items.length > 0 && <AnnouncementList items={latest.items} viewer={user} />}
      </section>

      <section aria-labelledby="links-heading" className="app-stack app-stack--tight">
        <h2 id="links-heading" className="heading-2">
          Quick links
        </h2>
        <ul className="gso-grid app-plain-list">
          {QUICK_LINKS.map(({ href, label, body, Icon }) => (
            <li key={href}>
              <Link href={href} className="gso-card app-home__link">
                <Icon aria-hidden="true" />
                <span className="gso-card__title">{label}</span>
                <span className="gso-card__meta">{body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function EventGrid({ events }: { events: EventListItem[] }) {
  return (
    <div className="gso-grid">
      {events.map((e) => (
        <EventCard key={e.id} event={e} headingLevel={3} />
      ))}
    </div>
  );
}

function AnnouncementList({ items, viewer }: { items: Announcement[]; viewer: { id: number; role: string } }) {
  return (
    <div className="app-feed">
      {items.map((a) => (
        <AnnouncementCard key={a.id} announcement={a} canEdit={canEdit(viewer, a)} headingLevel={3} clamp />
      ))}
    </div>
  );
}
