// /events: upcoming events, filterable by category (?category=sports) and by
// where they come from (?from=groups for events created here, ?from=stanford
// for events imported from Stanford's public calendars). 50 events a page,
// soonest first; "Show more events" links to the next page (?after=<cursor>).
// Signed-in students only. Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import {
  encodeCursor, listUpcomingEventsPage, parseCursor, type EventCursor, type EventListItem,
} from '@/lib/events/queries.ts';
import { canCreateEvent } from '@/lib/events/signups.js';
import { parseCategoryParam, type Category } from '@/lib/events/validation.js';
import { EventCard } from '@/components/events/EventCard.tsx';
import { CategoryFilter } from '@/components/events/CategoryFilter.tsx';
import { filteredEventsText, type Origin } from '@/lib/events/sources.js';
import { EventsNav } from '@/components/events/EventsNav.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';
import { noticeFor } from '@/lib/events/notices.ts';
import { FocusOnArrival } from '@/components/events/FocusOnArrival.tsx';

export const metadata: Metadata = { title: 'Events' };

// Always rendered per request: it depends on who's signed in and on today's date.
export const dynamic = 'force-dynamic';

type Loaded =
  | { state: 'ok'; events: EventListItem[]; next: EventCursor | null; canCreate: boolean }
  | { state: 'signed-out' }
  | { state: 'error' };

/** /events with these filters (either may be null), from the top or after a cursor. */
function listHref(category: Category | null, origin: Origin | null, after: EventCursor | null = null): string {
  const q = new URLSearchParams();
  if (category) q.set('category', category);
  if (origin) q.set('from', origin);
  if (after) q.set('after', encodeCursor(after));
  return q.size ? `/events?${q}` : '/events';
}

async function load(category: Category | null, origin: Origin | null, after: EventCursor | null): Promise<Loaded> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    const page = await listUpcomingEventsPage(await getDb(), { now: new Date(), category, origin, after });
    return { state: 'ok', ...page, canCreate: canCreateEvent(user) };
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
  const query = await searchParams;
  const category = parseCategoryParam(query.category);
// No source filter: it was removed because "Group events" was almost always
  // empty. Old ?from= links just show everything.
  const origin: Origin | null = null;
  const after = parseCursor(query.after);
  // Only "removed" lands here (after an admin removes an event).
  const notice = query.notice === 'removed' ? noticeFor('removed', { waitlistPosition: null }) : null;
  const result = await load(category, origin, after);
  return (
    <div className="gso-container">
      <PageHeader
        title="Events"
        lede="Academic, social, sports, and career events from groups across the GSB, plus GSB events from Stanford's public calendars."
        actions={
          result.state === 'ok' ? (
            <div className="app-actions">
              {/* design-system PageHeader: the primary action goes last. */}
              <Link href="/events/share" className={`gso-btn ${result.canCreate ? 'gso-btn--secondary' : 'gso-btn--primary'}`}>
                Share an event
              </Link>
              {result.canCreate && (
                <Link href="/events/new" className="gso-btn gso-btn--primary">
                  Create event
                </Link>
              )}
            </div>
          ) : undefined
        }
      />
      {notice && (
        <FocusOnArrival className="app-notice">
          <Alert variant={notice.variant} title={notice.title}>
            {notice.body}
          </Alert>
        </FocusOnArrival>
      )}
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
          <CategoryFilter selected={category} hrefFor={(c) => listHref(c, origin)} />
          {result.events.length === 0 && after ? (
            <div className="gso-empty">
              <CalendarDays aria-hidden="true" />
              <h2 className="gso-empty__title">No more events</h2>
              <p className="gso-empty__body">You&apos;ve reached the end of the list.</p>
              <Link href={listHref(category, origin)} className="gso-btn gso-btn--secondary">
                Back to soonest events
              </Link>
            </div>
          ) : result.events.length === 0 ? (
            <Empty category={category} origin={origin} canCreate={result.canCreate} />
          ) : (
            <>
              <div className="gso-grid gso-grid--3">
                {result.events.map((event) => (
                  <EventCard key={event.id} event={event} back={listHref(category, origin, after)} />
                ))}
              </div>
              {(result.next || after) && (
                <nav aria-label="More events" className="app-actions">
                  {result.next && (
                    <Link href={listHref(category, origin, result.next)} className="gso-btn gso-btn--secondary">
                      Show more events
                    </Link>
                  )}
                  {after && (
                    <Link href={listHref(category, origin)} className="gso-btn gso-btn--ghost">
                      Back to soonest events
                    </Link>
                  )}
                </nav>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Empty({ category, origin, canCreate }: { category: Category | null; origin: Origin | null; canCreate: boolean }) {
  if (category || origin) {
    return (
      <div className="gso-empty">
        <CalendarDays aria-hidden="true" />
        <h2 className="gso-empty__title">No {filteredEventsText(category, origin)} coming up</h2>
        <p className="gso-empty__body">Check back later, or see all upcoming events.</p>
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
      {canCreate && (
        <Link href="/events/new" className="gso-btn gso-btn--secondary">
          Create event
        </Link>
      )}
    </div>
  );
}
