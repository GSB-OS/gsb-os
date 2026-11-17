// Home is a signed-in student's overview, with a section for each module.
//
// Each section reads one module through that module's own read function, is
// capped to a few items, and loads in parallel with the others. If one fails,
// that section says so and the rest of the page still shows.
//
// Latest announcements shows the 5 newest from groups you follow. Events shows
// what you're going to or waitlisted for, then what's coming up this week
// (Events' getMyEvents() and getUpcomingEvents()). Marketplace shows the 3
// newest listings from its listing store. Academics and Rideshare are links.

import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Megaphone, ShoppingBag } from 'lucide-react';
import { getDb, requireUser, type User } from '@/lib/announcements/foundation.ts';
import { countFollowing, latestFromFollowed, type FeedItem } from '@/lib/announcements/queries.ts';
import { SEP, formatPosted, greeting } from '@/lib/announcements/format.ts';
import { getMyEvents, getUpcomingEvents, type EventListItem } from '@/lib/events/queries.ts';
import { formatEventWhen } from '@/lib/events/format.js';
import { getListingStore, type ListingCardData } from '@/lib/marketplace/store.ts';
import { formatPrice } from '@/lib/marketplace/format.js';
import { CATEGORY_LABELS } from '@/lib/marketplace/validation.js';
import { Alert, EmptyState, PageHeader, PinnedChip } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

const LIMITS = { announcements: 5, myEvents: 3, upcoming: 4, listings: 3 };

type Announcements = { items: FeedItem[]; following: number };
type MyEvent = EventListItem & { badge: 'going' | number };
type Events = { mine: MyEvent[]; upcoming: EventListItem[] };

async function loadAnnouncements(viewerId: number): Promise<Announcements> {
  const db = await getDb();
  const items = await latestFromFollowed(db, viewerId, { limit: LIMITS.announcements });
  // Counted only when there's nothing to show, to tell "follow some groups" from "nothing posted yet".
  return { items, following: items.length ? 1 : await countFollowing(db, viewerId) };
}

async function loadEvents(user: User, now: Date): Promise<Events> {
  const db = await getDb();
  const [mine, upcoming] = await Promise.all([getMyEvents(db, user, { now }), getUpcomingEvents(db, { now })]);
  const signedUp: MyEvent[] = [
    ...mine.going.map((e) => ({ ...e, badge: 'going' as const })),
    ...mine.waitlist.map((e) => ({ ...e, badge: e.position })),
  ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const ids = new Set(signedUp.map((e) => e.id));
  return {
    mine: signedUp.slice(0, LIMITS.myEvents),
    upcoming: upcoming.filter((e) => !ids.has(e.id) && e.endsAt > now).slice(0, LIMITS.upcoming),
  };
}

async function loadListings(): Promise<ListingCardData[]> {
  return (await getListingStore().listActive({ category: null })).slice(0, LIMITS.listings);
}

/** The value, or null after logging the error, so one module can't break Home. */
function settled<T>(result: PromiseSettledResult<T>, what: string): T | null {
  if (result.status === 'fulfilled') return result.value;
  console.error(`Home: loading ${what} failed:`, result.reason);
  return null;
}

export default async function HomePage() {
  const user = await requireUser();
  const now = new Date();
  const [a, e, l] = await Promise.allSettled([loadAnnouncements(user.id), loadEvents(user, now), loadListings()]);
  const announcements = settled(a, 'announcements');
  const events = settled(e, 'events');
  const listings = settled(l, 'listings');
  const firstName = user.name.trim().split(/\s+/)[0];

  return (
    <div className="gso-container">
      <PageHeader title={`${greeting(now)}, ${firstName}`} lede="What's new across GSB OS." />
      <div className="app-dash">
        <Section id="announcements" title="Latest announcements" more={{ href: '/announcements', label: 'All announcements' }}>
          {announcements === null ? (
            <LoadError what="announcements" />
          ) : announcements.items.length === 0 ? (
            <EmptyState
              icon={<Megaphone aria-hidden="true" />}
              title={announcements.following === 0 ? "You're not following any groups" : 'No announcements yet'}
              body={
                announcements.following === 0
                  ? 'Follow groups to see their announcements here.'
                  : "The groups you follow haven't posted anything yet."
              }
              action={
                <Link href="/announcements#groups" className="gso-btn gso-btn--secondary">
                  Browse groups
                </Link>
              }
            />
          ) : (
            <ul className="app-plainlist app-plainlist--tight">
              {announcements.items.map((item) => (
                <li key={item.id} className="app-row">
                  <div className="app-row__top">
                    {item.pinned && <PinnedChip />}
                    <Link href={`/announcements/${item.id}`} className="app-title-link heading-3">
                      {item.title}
                    </Link>
                  </div>
                  <p className="gso-card__meta">
                    {item.group.name}
                    {SEP}
                    <time dateTime={item.createdAt.toISOString()}>{formatPosted(item.createdAt, now)}</time>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="events" title="Events" more={{ href: '/events/mine', label: 'My events' }}>
          {events === null ? (
            <LoadError what="events" />
          ) : (
            <>
              <h3 className="heading-3">You&apos;re signed up</h3>
              {events.mine.length === 0 ? (
                <p className="gso-help">
                  You&apos;re not signed up for any events.{' '}
                  <Link href="/events/calendar?view=week" className="gso-link">
                    Browse this week&apos;s events
                  </Link>
                </p>
              ) : (
                <EventRows events={events.mine} />
              )}
              <h3 className="heading-3">Coming up this week</h3>
              {events.upcoming.length === 0 ? (
                <p className="gso-help">
                  Nothing else on this week.{' '}
                  <Link href="/events" className="gso-link">
                    Browse all events
                  </Link>
                </p>
              ) : (
                <EventRows events={events.upcoming} />
              )}
            </>
          )}
        </Section>

        <Section id="marketplace" title="Marketplace" more={{ href: '/marketplace', label: 'All listings' }}>
          {listings === null ? (
            <LoadError what="listings" />
          ) : listings.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag aria-hidden="true" />}
              title="Nothing for sale yet"
              body="Moving out or upgrading? Create the first listing."
              action={
                <Link href="/marketplace/new" className="gso-btn gso-btn--secondary">
                  Create listing
                </Link>
              }
            />
          ) : (
            <ul className="app-plainlist app-plainlist--tight">
              {listings.map((listing) => (
                <li key={listing.id} className="app-row">
                  <div className="app-row__top">
                    <Link href={`/marketplace/${listing.id}`} className="app-title-link heading-3">
                      {listing.title}
                    </Link>
                  </div>
                  <p className="gso-card__meta">
                    <span className="app-tabular">{formatPrice(listing.priceCents)}</span>
                    {SEP}
                    {CATEGORY_LABELS[listing.category]}
                    {SEP}
                    {listing.sellerName}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="academics" title="Academics">
          <p className="gso-help">Course reviews, professors and bidding tips, plus a planner for your two years.</p>
          <div className="app-actions">
            <Link href="/academics" className="gso-btn gso-btn--secondary">
              Course catalog
            </Link>
            <Link href="/academics/planner" className="gso-btn gso-btn--secondary">
              Course planner
            </Link>
          </div>
        </Section>

        <Section id="rideshare" title="Rideshare">
          <p className="gso-help">Heading to SFO, Tahoe or an off-campus event? Split the ride with classmates.</p>
          <div className="app-actions">
            <Link href="/rideshare" className="gso-btn gso-btn--secondary">
              Go to Rideshare
            </Link>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({
  id,
  title,
  more,
  children,
}: {
  id: string;
  title: string;
  more?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="app-section" aria-labelledby={id}>
      <div className="app-dash__head">
        <h2 id={id} className="heading-2">
          {title}
        </h2>
        {more && (
          <Link href={more.href} className="gso-link">
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function EventRows({ events }: { events: (EventListItem & { badge?: 'going' | number })[] }) {
  return (
    <ul className="app-plainlist app-plainlist--tight">
      {events.map((event) => (
        <li key={event.id} className="app-row">
          <div className="app-row__top">
            {event.status === 'cancelled' ? (
              <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>
            ) : event.badge === 'going' ? (
              <span className="gso-chip gso-chip--success gso-chip--plain">Going</span>
            ) : typeof event.badge === 'number' ? (
              <span className="gso-chip gso-chip--info gso-chip--plain">Waitlist #{event.badge}</span>
            ) : null}
            <Link href={`/events/${event.id}`} className="app-title-link heading-3">
              {event.title}
            </Link>
          </div>
          <p className="gso-card__meta">
            {event.location ? `${formatEventWhen(event.startsAt, event.endsAt)}${SEP}${event.location}` : formatEventWhen(event.startsAt, event.endsAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function LoadError({ what }: { what: string }) {
  return (
    <Alert variant="error" title={`We couldn't load ${what}`}>
      Try again in a minute.
    </Alert>
  );
}
