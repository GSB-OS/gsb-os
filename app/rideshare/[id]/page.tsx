// /rideshare/[id]: a ride's details, seats left and the Join / Leave / Close
// buttons. Riders' names and Stanford emails only for members of the ride,
// and each flight only for its rider and the person who posted (enforced in
// getRideDetail: nothing hidden is sent to the page). The person who posted
// also sees who joined and left (security audit SA-20).

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, getDb, type User } from '@/lib/rideshare/foundation.ts';
import { getRideDetail, parseRideId, REFUSALS, type Flight, type RideDetail } from '@/lib/rideshare/store.ts';
import { terminalLabel } from '@/lib/rideshare/validation.js';
import { Mail } from 'lucide-react';
import { closeRideAction, joinRideAction, leaveRideAction } from '@/lib/rideshare/actions.ts';
import { noticeFor } from '@/lib/rideshare/notices.ts';
import { fareSummary, hasDeparted, seatsText } from '@/lib/rideshare/trips.js';
import { TRANSPORT_LABELS, formatDateKey, formatWhen, rideBy, rideTitle } from '@/lib/rideshare/format.js';
import { FlightForm } from '@/components/rideshare/FlightForm.tsx';
import { SeatsChip } from '@/components/rideshare/RideCard.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/rideshare/ui.tsx';
import styles from '@/components/rideshare/rideshare.module.css';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Loaded = { state: 'ok'; ride: RideDetail; user: User } | { state: 'signed-out' } | { state: 'error' } | { state: 'missing' };

async function load(id: number | null): Promise<Loaded> {
  if (id === null) return { state: 'missing' };
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    const ride = await getRideDetail(await getDb(), user, id, { now: new Date() });
    return ride ? { state: 'ok', ride, user } : { state: 'missing' };
  } catch (e) {
    console.error(`Loading /rideshare/${id} failed:`, e);
    return { state: 'error' };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await load(parseRideId((await params).id));
  return { title: result.state === 'ok' ? rideTitle(result.ride) : 'Rideshare' };
}

export default async function RidePage({ params, searchParams }: Props) {
  const result = await load(parseRideId((await params).id));
  if (result.state === 'missing') notFound();
  const query = await searchParams;

  if (result.state !== 'ok') {
    return (
      <div className="gso-container">
        <PageHeader title="Rideshare" />
        {result.state === 'signed-out' ? (
          <SignedOut />
        ) : (
          <Alert variant="error" title="We couldn't load this ride">
            Try again in a minute.
          </Alert>
        )}
      </div>
    );
  }

  const { ride, user } = result;
  const now = new Date();
  const departed = hasDeparted(ride, now);
  const notice = noticeFor(query.notice);
  const fare = fareSummary(ride.estTotalFareCents, ride.memberCount, ride.maxPeople);
  const me = ride.riders?.find((r) => r.userId === user.id);
  const myFlight = me && me.flight !== 'hidden' ? me.flight : null;

  return (
    <div className="gso-container">
      <PageHeader
        eyebrow={ride.airport ? 'Airport ride' : undefined}
        title={rideTitle(ride)}
        lede={`${formatWhen(ride.departAt, ride.flexMinutes)} · ${rideBy(ride)}`}
      />
      <div className="app-stack">
        {notice && (
          <Alert variant={notice.variant} title={notice.title}>
            {notice.body}
          </Alert>
        )}
        {departed && <Alert variant="info" title="This ride has already left." />}

        {/* Phone order: details, seats, then riders. From 992px the seats panel moves to the right column. */}
        <div className="app-event">
          <div className="app-event__main">
            <section className="app-section" aria-labelledby="details">
              <h2 id="details" className="heading-2">
                Details
              </h2>
              <div className="app-chips">
                <SeatsChip ride={ride} />
                {ride.mine === 'organizer' && <span className="gso-chip gso-chip--info gso-chip--plain">You posted</span>}
                {ride.mine === 'member' && <span className="gso-chip gso-chip--info gso-chip--plain">You&apos;re in</span>}
              </div>
              <dl className="app-details">
                <dt>Leaving from</dt>
                <dd>{ride.originArea}</dd>
                <dt>Going to</dt>
                <dd>{ride.destination}</dd>
                <dt>When</dt>
                <dd>{formatWhen(ride.departAt, ride.flexMinutes)}</dd>
                <dt>How</dt>
                <dd>{ride.transport ? TRANSPORT_LABELS[ride.transport] : 'Not decided yet'}</dd>
                <dt>Group size</dt>
                <dd className="app-tabular">
                  {ride.memberCount} of {ride.maxPeople} people
                </dd>
                {fare && (
                  <>
                    <dt>Fare</dt>
                    <dd className="app-tabular">{fare}</dd>
                  </>
                )}
              </dl>
              {ride.notes && <p className="app-reading">{ride.notes}</p>}
              {fare && <p className="gso-help">An estimate. GSB OS doesn&apos;t handle payments; settle up among yourselves.</p>}
            </section>
          </div>

          <div className="app-event__panel">
            <SeatsPanel ride={ride} confirm={departed ? null : query.confirm} now={now} />
          </div>

          <div className="app-event__more app-stack">
            <Riders ride={ride} viewerId={user.id} />
            {ride.mine && ride.airport && !departed && (
              <FlightForm rideId={ride.id} airport={ride.airport} direction={ride.direction} flight={myFlight} />
            )}
            {ride.activity && <Activity ride={ride} />}
          </div>
        </div>

        <p>
          <Link href="/rideshare" className="gso-link">
            Back to all rides
          </Link>
        </p>
      </div>
    </div>
  );
}

function SeatsPanel({ ride, confirm, now }: { ride: RideDetail; confirm: unknown; now: Date }) {
  const departed = hasDeparted(ride, now);
  const seats = ride.status === 'closed' ? 'Closed' : seatsText(ride.memberCount, ride.maxPeople);
  const { join } = ride;

  return (
    <section className="app-panel" aria-labelledby="seats">
      <h2 id="seats" className="heading-3">
        Seats
      </h2>
      <p className="app-tabular">{seats}</p>
      {departed ? null : ride.mine === 'organizer' ? (
        ride.status === 'open' ? (
          confirm === 'close' ? (
            <div className="app-section" role="group" aria-labelledby="confirm-close">
              <p id="confirm-close">Close this ride? No one else can join. Riders already in it keep their seats.</p>
              <div className="app-actions">
                <form action={closeRideAction}>
                  <input type="hidden" name="rideId" value={ride.id} />
                  <button type="submit" className="gso-btn gso-btn--primary">
                    Close ride
                  </button>
                </form>
                <Link href={`/rideshare/${ride.id}`} className="gso-btn gso-btn--secondary">
                  Keep it open
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="gso-help">Close the ride once it&apos;s booked or full, so no one else joins.</p>
              <div className="app-actions">
                <Link href={`/rideshare/${ride.id}?confirm=close#seats`} className="gso-btn gso-btn--secondary">
                  Close ride
                </Link>
              </div>
            </>
          )
        ) : (
          <p className="gso-help">You closed this ride. No one else can join.</p>
        )
      ) : ride.mine === 'member' ? (
        confirm === 'leave' ? (
          <div className="app-section" role="group" aria-labelledby="confirm-leave">
            <p id="confirm-leave">Leave this ride? Your seat goes to whoever joins next{ride.airport ? ', and your flight is removed' : ''}.</p>
            <div className="app-actions">
              <form action={leaveRideAction}>
                <input type="hidden" name="rideId" value={ride.id} />
                <button type="submit" className="gso-btn gso-btn--danger">
                  Leave ride
                </button>
              </form>
              <Link href={`/rideshare/${ride.id}`} className="gso-btn gso-btn--secondary">
                Keep my seat
              </Link>
            </div>
          </div>
        ) : (
          <div className="app-actions">
            <Link href={`/rideshare/${ride.id}?confirm=leave#seats`} className="gso-btn gso-btn--danger">
              Leave ride
            </Link>
          </div>
        )
      ) : join.ok ? (
        <>
          <p className="gso-help">Riders in this ride will see your name and Stanford email, and you&apos;ll see theirs.</p>
          <form action={joinRideAction}>
            <input type="hidden" name="rideId" value={ride.id} />
            <button type="submit" className="gso-btn gso-btn--primary">
              Join ride
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="gso-help">{REFUSALS[join.reason]}</p>
          <div className="app-actions">
            <Link href="/rideshare/new" className="gso-btn gso-btn--secondary">
              Post a ride
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

function Riders({ ride, viewerId }: { ride: RideDetail; viewerId: number }) {
  return (
    <section className="app-section" aria-labelledby="riders">
      <h2 id="riders" className="heading-2">
        Riders
      </h2>
      {ride.riders === null ? (
        <p className="gso-help">Join to see riders&apos; names and Stanford emails. Only riders in this ride see them.</p>
      ) : (
        <>
          <p className="gso-help">Only riders in this ride see this list. Contact each other by Stanford email.</p>
          <EmailAll ride={ride} viewerId={viewerId} />
          <ul className={styles.riders}>
            {ride.riders.map((r) => (
              <li key={r.userId}>
                <strong>
                  {r.name}
                  {r.userId === viewerId ? ' (you)' : ''}
                  {r.isOrganizer ? ' · posted this ride' : ''}
                </strong>
                <a className="gso-link" href={mailto([r.email])}>
                  {r.email}
                </a>
                {ride.airport && r.flight !== 'hidden' && (
                  <span className="gso-help">
                    {r.flight ? flightLine(ride.airport, r.flight) : 'No flight added'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * "Email all riders": one email to everyone else in the ride (user test 2:
 * riders wanted an easy way to reach the whole group). Stanford email only;
 * GSB OS never stores phone numbers (CLAUDE.md hard rule 1).
 */
function EmailAll({ ride, viewerId }: { ride: RideDetail; viewerId: number }) {
  const others = (ride.riders ?? []).filter((r) => r.userId !== viewerId && r.email);
  if (others.length === 0) return null;
  const subject = `${rideTitle(ride)} · ${formatWhen(ride.departAt)}`;
  return (
    <div className="app-actions">
      <a className="gso-btn gso-btn--secondary" href={mailto(others.map((r) => r.email), subject)}>
        <Mail aria-hidden="true" />
        Email all riders
      </a>
      <p className="gso-help">
        Opens an email to {others.length === 1 ? 'the other rider' : `the ${others.length} other riders`} in this ride.
      </p>
    </div>
  );
}

/**
 * A mailto: link. Each address is percent-encoded, so an address containing
 * "?" or "&" can't add hidden recipients or headers (same issue as SA-29 in
 * Marketplace).
 */
function mailto(emails: string[], subject?: string): string {
  const to = emails.map((e) => encodeURIComponent(e)).join(',');
  return subject ? `mailto:${to}?subject=${encodeURIComponent(subject)}` : `mailto:${to}`;
}

/** "Flight UA 123 · Wed, Nov 18 · Terminal 2", with whichever parts were given. */
function flightLine(airport: string | null, f: Flight): string {
  const parts = [
    f.number && `Flight ${f.number.replace(/^([A-Z0-9]{2})(\d)/, '$1 $2')}`,
    f.number && f.date && formatDateKey(f.date),
    terminalLabel(airport, f.terminal),
  ].filter(Boolean);
  return parts.join(' · ');
}

function Activity({ ride }: { ride: RideDetail }) {
  const log = ride.activity ?? [];
  return (
    <section className="app-section" aria-labelledby="activity">
      <h2 id="activity" className="heading-2">
        Who joined and left
      </h2>
      <p className="gso-help">Only you see this, as the person who posted the ride.</p>
      {log.length === 0 ? (
        <p>No one has joined yet.</p>
      ) : (
        <ul className="app-list">
          {log.map((a, i) => (
            <li key={i}>
              {a.name} {a.action} · <span className="app-tabular">{formatWhen(a.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
