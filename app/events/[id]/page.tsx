// /events/[id]: details, host group, counts, your status and the sign-up
// buttons. Attendee names only for the organizer and admins (enforced in
// getEventDetail); everyone else sees counts. Imported events (from Stanford
// calendars) have no sign-ups here: the panel links to the event on its own
// site instead, and they can't be edited.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, getDb, type User } from '@/lib/events/foundation.ts';
import { getEventDetail, type EventDetail } from '@/lib/events/queries.ts';
import { canRemoveEvent, parseEventId, REFUSALS } from '@/lib/events/mutations.ts';
import { noticeFor } from '@/lib/events/notices.ts';
import { leaveAction, removeEventAction, signUpAction } from '@/lib/events/actions.ts';
import { headers } from 'next/headers';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { eventHref, parseBackParam } from '@/lib/events/backlink.js';
import { googleCalendarUrl, outlookCalendarUrl } from '@/lib/events/calendar-links.js';
import { AddToCalendar } from '@/components/events/AddToCalendar.tsx';
import { FocusOnArrival } from '@/components/events/FocusOnArrival.tsx';
import { SubmitButton } from '@/components/events/SubmitButton.tsx';
import { SaveButton } from '@/components/events/SaveButton.tsx';
import { formatCapacity, formatDateTime, formatDeadline, formatEventWhen } from '@/lib/events/format.js';
import { isImported, isShared, SOURCE_IN_SENTENCE, SOURCE_LABELS } from '@/lib/events/sources.js';
import { Alert, CapacityMeter, CategoryChip, DateBlock, PageHeader, SignedOut, SourceChip, shortName } from '@/components/events/ui.tsx';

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
  const notice = noticeFor(query.notice, { waitlistPosition: event.mine?.position ?? null, until: query.until });
  const confirmLeave = query.confirm === 'leave' && event.mine !== null && event.open.ok;
  const canRemove = canRemoveEvent(result.user);
  const imported = isImported(event.source);
  const pageUrl = await eventPageUrl(event.id);
  const confirmRemove = canRemove && query.confirm === 'remove';
  // The list or calendar view the student came from, with its filters (?back).
  const back = parseBackParam(query.back);

  return (
    <div className="gso-container">
      <PageHeader
        title={event.title}
        backLink={
          <p className="app-backlink app-backlink--top">
            <Link href={back.href} className="gso-link">
              <ArrowLeft aria-hidden="true" />
              {back.label}
            </Link>
          </p>
        }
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
          <FocusOnArrival>
            <Alert variant={notice.variant} title={notice.title}>
              {notice.body}
            </Alert>
          </FocusOnArrival>
        )}
        {event.status === 'cancelled' && query.notice !== 'cancelled_by_you' && (
          <Alert variant="warning" title="Event cancelled" />
        )}

        {/* Phone order: details, sign-ups, then the organizer and admin sections.
            From 768px the sign-up panel moves to the right column. */}
        <div className="app-event">
          <div className="app-event__main">
            <section className="app-panel" aria-labelledby="details">
              <h2 id="details" className="heading-3">
                Details
              </h2>
              <div className="app-chips app-chips--dated">
                <DateBlock instant={event.startsAt} />
                <CategoryChip category={event.category} />
                {imported && <SourceChip source={event.source} />}
                {event.status === 'cancelled' && <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>}
              </div>
              <dl className="app-details app-details--labels">
                <dt>When</dt>
                <dd>{formatEventWhen(event.startsAt, event.endsAt)}</dd>
                <dt>Where</dt>
                <dd>{event.location ?? 'Location to be announced'}</dd>
                {event.signupDeadline && (
                  <>
                    <dt>Sign up by</dt>
                    <dd>
                      {formatDeadline(event.signupDeadline)}
                      {event.signupDeadline <= new Date() && ' (sign-ups closed)'}
                    </dd>
                  </>
                )}
                {isShared(event.source) ? (
                  <>
                    <dt>Posted by</dt>
                    <dd>{event.postedBy}</dd>
                    <dt>Shared from</dt>
                    <dd>{SOURCE_LABELS[event.source]}</dd>
                    {event.sharedByName && (
                      <>
                        <dt>Shared on GSB OS by</dt>
                        <dd>{shortName(event.sharedByName)}</dd>
                      </>
                    )}
                  </>
                ) : imported ? (
                  <>
                    <dt>Listed on</dt>
                    <dd>{SOURCE_LABELS[event.source]}</dd>
                  </>
                ) : (
                  <>
                    <dt>Host group</dt>
                    <dd>{event.group?.name ?? 'None'}</dd>
                  </>
                )}
              </dl>
              {event.description && <p className="app-reading">{event.description}</p>}
              {event.status === 'scheduled' && (
                <div className="app-actions">
                  <SaveButton eventId={event.id} title={event.title} saved={event.saved} back={back.href} variant="full" />
                  <AddToCalendar
                    google={googleCalendarUrl(event, { url: pageUrl })}
                    outlook={outlookCalendarUrl(event, { url: pageUrl })}
                    ics={`/events/${event.id}/ics`}
                  />
                </div>
              )}
            </section>
          </div>

          <div className="app-event__panel">
            {imported ? <SourcePanel event={event} /> : <SignupPanel event={event} confirmLeave={confirmLeave} back={back.href} />}
          </div>

          {((event.attendees && !imported) || canRemove) && (
            <div className="app-event__more app-stack">
              {event.attendees && !imported && <Attendees event={event} viewerId={result.user.id} />}
              {canRemove && <RemoveSection event={event} confirm={confirmRemove} back={back.href} />}
            </div>
          )}
        </div>

        <p className="app-backlink">
          <Link href={back.href} className="gso-link">
            {back.label}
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

/** This event page's full URL, for the link back in calendar entries (as the .ics route builds it). */
async function eventPageUrl(id: number): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}/events/${id}`;
}

/** Imported events: where to see details and register, on the source site. */
function SourcePanel({ event }: { event: EventDetail }) {
  const site = SOURCE_IN_SENTENCE[event.source];
  if (isShared(event.source)) {
    return (
      <section className="app-panel" aria-labelledby="registration">
        <h2 id="registration" className="heading-3">
          Registration
        </h2>
        <p>
          {event.postedBy} shared this event{event.source === 'blast' ? ' in an MBA blast' : event.source === 'careerhub' ? ' on CareerHub' : ''}. Sign-up, if it
          needs one, happens {event.externalUrl ? 'at the link' : 'as the email says'}, not in GSB OS.
        </p>
        {event.externalUrl && (
          <div className="app-actions">
            <a href={event.externalUrl} className="gso-btn gso-btn--primary" target="_blank" rel="noopener noreferrer">
              {/* "RSVP" is what people come to do (user test, Dec 2). */}
              {event.source === 'careerhub' ? 'RSVP on CareerHub' : 'RSVP'}
              <ExternalLink aria-hidden="true" />
            </a>
          </div>
        )}
        <p className="gso-help">
          {event.externalUrl ? 'Opens in a new tab. ' : ''}
          {event.source === 'careerhub' ? 'CareerHub asks you to sign in with your Stanford account.' : event.source === 'blast' ? 'Check the original email for any changes.' : 'Check the event’s page for any changes.'}
        </p>
      </section>
    );
  }
  return (
    <section className="app-panel" aria-labelledby="registration">
      <h2 id="registration" className="heading-3">
        Registration
      </h2>
      <p>This event is listed on {site}. Sign-up, if it needs one, happens there, not in GSB OS.</p>
      {event.externalUrl && (
        <div className="app-actions">
          <a href={event.externalUrl} className="gso-btn gso-btn--primary" target="_blank" rel="noopener noreferrer">
            Details and registration on {site}
            <ExternalLink aria-hidden="true" />
          </a>
        </div>
      )}
      <p className="gso-help">
        Opens in a new tab.
        {event.lastImportedAt && ` Last updated from ${site} on ${formatDateTime(event.lastImportedAt)}.`}
      </p>
    </section>
  );
}

function SignupPanel({ event, confirmLeave, back }: { event: EventDetail; confirmLeave: boolean; back: string }) {
  const { mine, open } = event;
  const full = event.counts.spotsLeft === 0 || event.counts.waitlist > 0;
  const leaveLabel = mine?.status === 'waitlist' ? 'Leave waitlist' : 'Leave event';

  return (
    <section className="app-panel" aria-labelledby="signup">
      <h2 id="signup" className="heading-3">
        Sign-ups
      </h2>
      <p className="app-tabular">{formatCapacity(event.counts)}</p>
      {event.counts.capacity !== null && (
        <CapacityMeter going={event.counts.going} capacity={event.counts.capacity} category={event.category} />
      )}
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
              <input type="hidden" name="back" value={back} />
              <SubmitButton className="gso-btn gso-btn--danger" pendingLabel="Leaving…">
                {leaveLabel}
              </SubmitButton>
            </form>
            <Link href={eventHref(event.id, back)} className="gso-btn gso-btn--secondary">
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
            <Link href={eventHref(event.id, back, { confirm: 'leave' })} className="gso-btn gso-btn--danger">
              {leaveLabel}
            </Link>
          </div>
        </>
      ) : (
        <>
          {full && <p className="gso-help">This event is full. Join the waitlist to get the next spot.</p>}
          <form action={signUpAction}>
            <input type="hidden" name="eventId" value={event.id} />
            <input type="hidden" name="back" value={back} />
            <SubmitButton className="gso-btn gso-btn--primary" pendingLabel={full ? 'Joining waitlist…' : 'Signing up…'}>
              {full ? 'Join waitlist' : 'Sign up'}
            </SubmitButton>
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

/**
 * Admins only: remove the event for good (moderation), confirmed on the page
 * as Button.md asks for danger actions. Separate from cancelling, which the
 * organizer does from the edit page and which keeps the event visible.
 */
function RemoveSection({ event, confirm, back }: { event: EventDetail; confirm: boolean; back: string }) {
  return (
    <section className="app-section" aria-labelledby="remove">
      <h2 id="remove" className="heading-2">
        Remove this event
      </h2>
      {confirm ? (
        <>
          <p>
            {isShared(event.source)
              ? `Remove ${event.title}? It's deleted from GSB OS for everyone, unless someone shares it again.`
              : isImported(event.source)
              ? `Remove ${event.title}? It's deleted from GSB OS for everyone. If it's still listed on ${SOURCE_IN_SENTENCE[event.source]}, the next daily import adds it back.`
              : `Remove ${event.title}? It's deleted for everyone, with all its sign-ups. This can't be undone.`}
          </p>
          <div className="app-actions">
            <form action={removeEventAction}>
              <input type="hidden" name="eventId" value={event.id} />
              <input type="hidden" name="back" value={back} />
              <SubmitButton className="gso-btn gso-btn--danger" pendingLabel="Removing…">
                Remove event
              </SubmitButton>
            </form>
            <Link href={eventHref(event.id, back)} className="gso-btn gso-btn--secondary">
              Keep event
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="gso-help">
            {isShared(event.source)
              ? `Admins only, for moderation. This event was shared from ${SOURCE_IN_SENTENCE[event.source]}, so it can't be edited or cancelled here.`
              : isImported(event.source)
              ? `Admins only, for moderation. This event is imported from ${SOURCE_IN_SENTENCE[event.source]}, so it can't be edited or cancelled here.`
              : 'Admins only, for moderation. Removing deletes the event and its sign-ups. To call it off but keep it visible, cancel it from Edit event instead.'}
          </p>
          <div className="app-actions">
            <Link href={`${eventHref(event.id, back, { confirm: 'remove' })}#remove`} className="gso-btn gso-btn--danger">
              Remove event
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
