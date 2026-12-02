// /events/mine: events you're going to, waitlisted for (with your place in
// line), and, for group leaders and admins, events you organize. Upcoming
// only; cancelled events stay so nobody misses the news.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarCheck, CalendarClock, CalendarPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { getMyEvents, type EventListItem, type MyEvents } from '@/lib/events/queries.ts';
import { EventCard } from '@/components/events/EventCard.tsx';
import { EventsNav } from '@/components/events/EventsNav.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';

export const metadata: Metadata = { title: 'My events' };
export const dynamic = 'force-dynamic';

async function load(): Promise<{ state: 'ok'; mine: MyEvents } | { state: 'signed-out' } | { state: 'error' }> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    return { state: 'ok', mine: await getMyEvents(await getDb(), user, { now: new Date() }) };
  } catch (e) {
    console.error('Loading /events/mine failed:', e);
    return { state: 'error' };
  }
}

export default async function MyEventsPage() {
  const result = await load();
  return (
    <div className="gso-container">
      <PageHeader title="My events" lede="Upcoming events you've signed up for." />
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load your events">
          Try again in a minute.
        </Alert>
      )}
      {result.state === 'ok' && (
        <div className="app-stack">
          <EventsNav current="mine" />

          <Section id="going" title="Going" events={result.mine.going} badge={() => <Chip kind="success">Going</Chip>}>
            <Empty
              icon={<CalendarCheck aria-hidden="true" />}
              title="You're not signed up for any events"
              body="Events you sign up for show up here."
              action={{ href: '/events/calendar?view=week', label: "Browse this week's events" }}
            />
          </Section>

          <Section
            id="waitlisted"
            title="Waitlisted"
            lede="If a spot opens, you're in automatically, in the order people joined."
            events={result.mine.waitlist}
            badge={(e) => <Chip kind="info">Waitlist #{e.position}</Chip>}
          >
            <Empty
              icon={<CalendarClock aria-hidden="true" />}
              title="You're not on any waitlists"
              body="When an event is full, join its waitlist from the event page to get the next spot."
            />
          </Section>

          {result.mine.organizing && (
            <Section id="organizing" title="Events you organize" events={result.mine.organizing}>
              <Empty
                icon={<CalendarPlus aria-hidden="true" />}
                title="You haven't created any upcoming events"
                body="Events you create show up here, with who's going."
                action={{ href: '/events/new', label: 'Create event' }}
              />
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

function Chip({ kind, children }: { kind: 'success' | 'info'; children: ReactNode }) {
  return <span className={`gso-chip gso-chip--${kind} gso-chip--plain app-tabular`}>{children}</span>;
}

function Section<T extends EventListItem>({
  id,
  title,
  lede,
  events,
  badge,
  children,
}: {
  id: string;
  title: string;
  lede?: string;
  events: T[];
  badge?: (e: T) => ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="app-section" aria-labelledby={id}>
      <h2 id={id} className="heading-2">
        {title}
      </h2>
      {lede && events.length > 0 && <p className="gso-help">{lede}</p>}
      {events.length === 0 ? (
        children
      ) : (
        <div className="gso-grid gso-grid--3">
          {events.map((e) => (
            <EventCard key={e.id} event={e} headingLevel={3} back="/events/mine" badge={e.status === 'cancelled' ? undefined : badge?.(e)} />
          ))}
        </div>
      )}
    </section>
  );
}

/** design-system/components/EmptyState.md: icon, title, one sentence, usually one button. */
function Empty({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="gso-empty">
      {icon}
      <h3 className="gso-empty__title">{title}</h3>
      <p className="gso-empty__body">{body}</p>
      {action && (
        <Link href={action.href} className="gso-btn gso-btn--secondary">
          {action.label}
        </Link>
      )}
    </div>
  );
}
