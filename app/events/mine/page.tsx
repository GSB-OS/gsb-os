// /events/mine: events you're going to, waitlisted for (with your place in
// line), and, for group leaders and admins, events you organize. Upcoming
// only; cancelled events stay so nobody misses the news.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarCheck, CalendarClock, CalendarPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { getMyEvents, parsePageParam, type EventListItem, type MyEvents, type MyEventsSection, type PageInfo } from '@/lib/events/queries.ts';
import { Pager } from '@/components/events/Pager.tsx';
import { EventCard } from '@/components/events/EventCard.tsx';
import { EventsNav } from '@/components/events/EventsNav.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';

export const metadata: Metadata = { title: 'My events' };
export const dynamic = 'force-dynamic';

type Pages = Record<MyEventsSection, number>;

/** /events/mine with one section moved to page `n`, keeping the others' pages. */
function mineHref(pages: Pages, section: MyEventsSection, n: number): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...pages, [section]: n })) if (value > 1) q.set(key, String(value));
  const anchor = section === 'waitlist' ? 'waitlisted' : section;
  return `/events/mine${q.size ? `?${q}` : ''}#${anchor}`;
}

async function load(pages: Pages): Promise<{ state: 'ok'; mine: MyEvents } | { state: 'signed-out' } | { state: 'error' }> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    return { state: 'ok', mine: await getMyEvents(await getDb(), user, { now: new Date(), pages }) };
  } catch (e) {
    console.error('Loading /events/mine failed:', e);
    return { state: 'error' };
  }
}

export default async function MyEventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = await searchParams;
  const pages: Pages = {
    going: parsePageParam(q.going),
    waitlist: parsePageParam(q.waitlist),
    organizing: parsePageParam(q.organizing),
  };
  const result = await load(pages);
  const pager = (section: MyEventsSection, info: PageInfo | null, label: string) =>
    info && <Pager info={info} hrefFor={(n) => mineHref(pages, section, n)} label={label} />;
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
          {pager('going', result.mine.pages.going, 'Going pages')}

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
          {pager('waitlist', result.mine.pages.waitlist, 'Waitlisted pages')}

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
          {pager('organizing', result.mine.pages.organizing, 'Events you organize pages')}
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
            <EventCard key={e.id} event={e} headingLevel={3} badge={e.status === 'cancelled' ? undefined : badge?.(e)} />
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
