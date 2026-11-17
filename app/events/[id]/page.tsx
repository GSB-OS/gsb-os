// /events/[id]: details, host group, counts, your status and the sign-up
// buttons. Attendee names only for the organizer and admins (enforced in
// getEventDetail); everyone else sees counts.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, getDb, type User } from '@/lib/events/foundation.ts';
import { getEventDetail, type EventDetail } from '@/lib/events/queries.ts';
import { parseEventId, REFUSALS } from '@/lib/events/mutations.ts';
import { noticeFor } from '@/lib/events/notices.ts';
import { leaveAction, signUpAction } from '@/lib/events/actions.ts';
import { formatCapacity, formatEventWhen } from '@/lib/events/format.js';
import { Alert, CategoryChip, PageHeader, SignedOut, shortName } from '@/components/events/ui.tsx';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Loaded = { state: 'ok'; event: EventDetail; user: User } | { state: 'signed-out' } | { state: 'error' } | { state: 'missing' };

async function load(id: number | null): Promise<Loaded> {
  if (id === null) return { state: 'missing' };
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    const event = await getEventDetail(await getDb(), id, user, { now: new Date() });
    return event ? { state: 'ok', event, user } : { state: 'missing' };
  } catch (e) {
    console.error(`Loading /events/${id} failed:`, e);
    return { state: 'error' };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await load(parseEventId((await params).id));
  return { title: result.state === 'ok' ? result.event.title : 'Events' };
}

export default async function EventPage({ params, searchParams }: Props) {
  const result = await load(parseEventId((await params).id));
  if (result.state === 'missing') notFound();
  const query = await searchParams;

  if (result.state !== 'ok') {
    return (
      <div className="gso-container">
        <PageHeader title="Events" />
        {result.state === 'signed-out' ? (
          <SignedOut />
        ) : (
          <Alert variant="error" title="We couldn't load this event">
            Try again in a minute.
          </Alert>
        )}
      </div>
    );
  }

  const { event } = result;
  const notice = noticeFor(query.notice, { waitlistPosition: event.mine?.position ?? null });
  const confirmLeave = query.confirm === 'leave' && event.mine !== null && event.open.ok;

  return (
    <div className="gso-container">
      <PageHeader
        title={event.title}
        actions={
          event.canManage && event.open.ok ? (
            <Link href={`/events/${event.id}/edit`} className="gso-btn gso-btn--secondary">
              Edit event
            </Link>
          ) : undefined
        }
      />
      <div className="app-stack">
        {notice && (
          <Alert variant={notice.variant} title={notice.title}>
            {notice.body}
          </Alert>
        )}
        {event.status === 'cancelled' && query.notice !== 'cancelled_by_you' && (
          <Alert variant="warning" title="Event cancelled" />
        )}

        <div className="app-event">
          <div className="app-stack">
            <section className="app-section" aria-labelledby="details">
              <h2 id="details" className="heading-2">
                Details
              </h2>
              <div className="app-chips">
                <CategoryChip category={event.category} />
                {event.status === 'cancelled' && <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>}
              </div>
              <dl className="app-details">
                <dt>When</dt>
                <dd>{formatEventWhen(event.startsAt, event.endsAt)}</dd>
                <dt>Where</dt>
                <dd>{event.location ?? 'Location to be announced'}</dd>
                <dt>Host group</dt>
                <dd>{event.group?.name ?? 'None'}</dd>
              </dl>
              {event.description && <p className="app-reading">{event.description}</p>}
            </section>

            {event.attendees && <Attendees event={event} viewerId={result.user.id} />}
          </div>

          <SignupPanel event={event} confirmLeave={confirmLeave} />
        </div>

        <p>
          <Link href="/events" className="gso-link">
            Back to all events
          </Link>
        </p>
      </div>
    </div>
  );
}

function spotsText(event: EventDetail): string {
  const { spotsLeft, capacity } = event.counts;
  if (capacity === null) return 'No limit';
  if (spotsLeft === 0) return 'Full';
  return spotsLeft === 1 ? '1 spot left' : `${spotsLeft} spots left`;
}

function SignupPanel({ event, confirmLeave }: { event: EventDetail; confirmLeave: boolean }) {
  const { mine, open } = event;
  const full = event.counts.spotsLeft === 0 || event.counts.waitlist > 0;
  const leaveLabel = mine?.status === 'waitlist' ? 'Leave waitlist' : 'Leave event';

  return (
    <section className="app-panel" aria-labelledby="signup">
      <h2 id="signup" className="heading-3">
        Sign-ups
      </h2>
      <p className="app-tabular">{formatCapacity(event.counts)}</p>
      {event.status === 'scheduled' && <p className="gso-help app-tabular">{spotsText(event)}</p>}

      {mine && (
        <div className="app-chips">
          {mine.status === 'going' ? (
            <span className="gso-chip gso-chip--success gso-chip--plain">Going</span>
          ) : (
            <span className="gso-chip gso-chip--info gso-chip--plain">Waitlist #{mine.position}</span>
          )}
        </div>
      )}

      {!open.ok ? (
        <p className="gso-help">{REFUSALS[open.reason]}</p>
      ) : confirmLeave && mine ? (
        <div className="app-section" role="group" aria-labelledby="confirm-leave">
          <p id="confirm-leave">
            {mine.status === 'waitlist'
              ? `Leave the waitlist for ${event.title}? You'll lose your place in line.`
              : event.counts.waitlist > 0
                ? `Leave ${event.title}? Your spot goes to the next person on the waitlist.`
                : `Leave ${event.title}? You can sign up again while there's room.`}
          </p>
          <div className="app-actions">
            <form action={leaveAction}>
              <input type="hidden" name="eventId" value={event.id} />
              <button type="submit" className="gso-btn gso-btn--danger">
                {leaveLabel}
              </button>
            </form>
            <Link href={`/events/${event.id}`} className="gso-btn gso-btn--secondary">
              {mine.status === 'waitlist' ? 'Stay on waitlist' : 'Keep my spot'}
            </Link>
          </div>
        </div>
      ) : mine ? (
        <>
          {mine.status === 'waitlist' && (
            <p className="gso-help">
              You&apos;re #{mine.position} on the waitlist. If a spot opens, you&apos;re in automatically.
            </p>
          )}
          <div className="app-actions">
            <Link href={`/events/${event.id}?confirm=leave`} className="gso-btn gso-btn--danger">
              {leaveLabel}
            </Link>
          </div>
        </>
      ) : (
        <>
          {full && <p className="gso-help">This event is full. Join the waitlist to get the next spot.</p>}
          <form action={signUpAction}>
            <input type="hidden" name="eventId" value={event.id} />
            <button type="submit" className="gso-btn gso-btn--primary">
              {full ? 'Join waitlist' : 'Sign up'}
            </button>
          </form>
        </>
      )}

      {!event.attendees && <p className="gso-help">Only the organizer and admins see who&apos;s going.</p>}
    </section>
  );
}

function Attendees({ event, viewerId }: { event: EventDetail; viewerId: number }) {
  const attendees = event.attendees!;
  const isOrganizer = event.createdBy === viewerId;
  return (
    <section className="app-section" aria-labelledby="attendees">
      <h2 id="attendees" className="heading-2">
        Who&apos;s going
      </h2>
      <p className="gso-help">
        {isOrganizer ? 'Only you and admins can see this list.' : 'Only the organizer and admins can see this list.'}
      </p>
      {attendees.going.length === 0 ? (
        <p>No one has signed up yet.</p>
      ) : (
        <ul className="app-list">
          {attendees.going.map((name, i) => (
            <li key={i}>{shortName(name)}</li>
          ))}
        </ul>
      )}
      {attendees.waitlist.length > 0 && (
        <>
          <h3 className="heading-3">Waitlist</h3>
          <ol className="app-list app-tabular">
            {attendees.waitlist.map((name, i) => (
              <li key={i}>{shortName(name)}</li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
