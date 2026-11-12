// /events: upcoming events, read-only (Week 8 target in docs/modules/events.md).
// Signed-in students only. Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import { CalendarDays, CircleX, Lock } from 'lucide-react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { listUpcomingEvents, type EventListItem } from '@/lib/events/queries.ts';
import { EventCard } from '@/components/events/EventCard.tsx';

export const metadata: Metadata = { title: 'Events' };

// Always rendered per request: it depends on who's signed in and on today's date.
export const dynamic = 'force-dynamic';

type Loaded = { state: 'ok'; events: EventListItem[] } | { state: 'signed-out' } | { state: 'error' };

async function load(): Promise<Loaded> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    return { state: 'ok', events: await listUpcomingEvents(await getDb(), { now: new Date() }) };
  } catch (e) {
    console.error('Loading /events failed:', e);
    return { state: 'error' };
  }
}

export default async function EventsPage() {
  const result = await load();
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <h1 className="gso-pagehead__title">Events</h1>
          <p className="gso-pagehead__lede">Academic, social, sports, and career events from groups across the GSB.</p>
        </div>
      </div>
      {result.state === 'error' && <LoadError />}
      {result.state === 'signed-out' && (
        <div className="gso-empty">
          <Lock aria-hidden="true" />
          <h2 className="gso-empty__title">Sign in to see events</h2>
          <p className="gso-empty__body">Events are only shown to signed-in Stanford students.</p>
        </div>
      )}
      {result.state === 'ok' && result.events.length === 0 && (
        <div className="gso-empty">
          <CalendarDays aria-hidden="true" />
          <h2 className="gso-empty__title">No upcoming events</h2>
          <p className="gso-empty__body">
            When group leaders post academic, social, sports, and career events, they&apos;ll show up here.
          </p>
        </div>
      )}
      {result.state === 'ok' && result.events.length > 0 && (
        <div className="gso-grid gso-grid--3">
          {result.events.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}

function LoadError() {
  return (
    <div className="gso-alert gso-alert--error" role="alert">
      <CircleX aria-hidden="true" />
      <div>
        <p className="gso-alert__title">We couldn&apos;t load events</p>
        <p className="gso-alert__body">
          Try again in a minute.
          {process.env.NODE_ENV !== 'production' && ' (Dev: run npm run db:seed, and check the terminal for the error.)'}
        </p>
      </div>
    </div>
  );
}
