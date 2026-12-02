// /events/mine: events you saved (the star), then events you're going to and
// waitlisted for (with your place in line), and, for group leaders and admins,
// events you organize. Upcoming only; cancelled events stay so nobody misses
// the news. Most events sign up elsewhere (CareerHub, Partiful), so Going and
// Waitlisted show only when they have something (user test, Dec 2).

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarPlus, Star } from 'lucide-react';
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
  // Every upcoming saved event is in mine.saved, so this marks the stars on all the cards.
  const savedIds = new Set(result.state === 'ok' ? result.mine.saved.map((e) => e.id) : []);
  return (
    <div className="gso-container">
      <PageHeader title="My events" lede="Upcoming events you've saved or signed up for." />
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load your events">
          Try again in a minute.
        </Alert>
      )}
      {result.state === 'ok' && (
        <div className="app-stack">
          <EventsNav current="mine" />

          <Section id="saved" title="Saved" events={result.mine.saved} savedIds={savedIds}>
            <Empty
              icon={<Star aria-hidden="true" />}
              title="No saved events yet"
              body="Tap the star on an event to keep it here."
              action={{ href: '/events', label: 'Browse events' }}
            />
          </Section>

          {result.mine.going.length > 0 && (
            <Section id="going" title="Going" events={result.mine.going} savedIds={savedIds} badge={() => <Chip kind="success">Going</Chip>}>
              {null}
            </Section>
          )}

          {result.mine.waitlist.length > 0 && (
            <Section
              id="waitlisted"
              title="Waitlisted"
              lede="If a spot opens, you're in automatically, in the order people joined."
              events={result.mine.waitlist}
              savedIds={savedIds}
              badge={(e) => <Chip kind="info">Waitlist #{e.position}</Chip>}
            >
              {null}
            </Section>
          )}

          {result.mine.organizing && (
            <Section id="organizing" title="Events you organize" events={result.mine.organizing} savedIds={savedIds}>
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
  savedIds,
  badge,
  children,
}: {
  id: string;
  title: string;
  lede?: string;
  events: T[];
  savedIds: Set<number>;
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
            <EventCard key={e.id} event={e} headingLevel={3} back="/events/mine" saved={savedIds.has(e.id)} badge={e.status === 'cancelled' ? undefined : badge?.(e)} />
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
