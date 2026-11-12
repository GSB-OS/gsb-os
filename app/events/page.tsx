// /events: upcoming events, filterable by category (?category=sports).
// Signed-in students only. Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { listUpcomingEvents, type EventListItem } from '@/lib/events/queries.ts';
import { canCreateEvent } from '@/lib/events/signups.js';
import { parseCategoryParam, type Category } from '@/lib/events/validation.js';
import { EventCard } from '@/components/events/EventCard.tsx';
import { CategoryFilter } from '@/components/events/CategoryFilter.tsx';
import { EventsNav } from '@/components/events/EventsNav.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';

export const metadata: Metadata = { title: 'Events' };

// Always rendered per request: it depends on who's signed in and on today's date.
export const dynamic = 'force-dynamic';

type Loaded =
  | { state: 'ok'; events: EventListItem[]; canCreate: boolean }
  | { state: 'signed-out' }
  | { state: 'error' };

async function load(category: Category | null): Promise<Loaded> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    const events = await listUpcomingEvents(await getDb(), { now: new Date(), category });
    return { state: 'ok', events, canCreate: canCreateEvent(user) };
  } catch (e) {
    console.error('Loading /events failed:', e);
    return { state: 'error' };
  }
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const category = parseCategoryParam((await searchParams).category);
  const result = await load(category);
  return (
    <div className="gso-container">
      <PageHeader
        title="Events"
        lede="Academic, social, sports, and career events from groups across the GSB."
        actions={
          result.state === 'ok' && result.canCreate ? (
            <Link href="/events/new" className="gso-btn gso-btn--primary">
              Create event
            </Link>
          ) : undefined
        }
      />
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load events">
          Try again in a minute.
          {process.env.NODE_ENV !== 'production' && ' (Dev: run npm run db:seed, and check the terminal for the error.)'}
        </Alert>
      )}
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'ok' && (
        <div className="app-stack app-stack--tight">
          <EventsNav current="list" />
          <CategoryFilter selected={category} />
          {result.events.length === 0 ? (
            <Empty category={category} />
          ) : (
            <div className="gso-grid gso-grid--3">
              {result.events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Empty({ category }: { category: Category | null }) {
  if (category) {
    return (
      <div className="gso-empty">
        <CalendarDays aria-hidden="true" />
        <h2 className="gso-empty__title">No {category} events coming up</h2>
        <p className="gso-empty__body">Check back later, or see events in every category.</p>
        <Link href="/events" className="gso-btn gso-btn--secondary">
          See all events
        </Link>
      </div>
    );
  }
  return (
    <div className="gso-empty">
      <CalendarDays aria-hidden="true" />
      <h2 className="gso-empty__title">No upcoming events</h2>
      <p className="gso-empty__body">
        When group leaders post academic, social, sports, and career events, they&apos;ll show up here.
      </p>
    </div>
  );
}
