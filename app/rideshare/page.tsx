// /rideshare: upcoming rides, grouped by day (Pacific), filterable by
// destination (?to=sfo). Signed-in students only. Copy follows
// design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { Car, Plus } from 'lucide-react';
import { currentUser, getDb } from '@/lib/rideshare/foundation.ts';
import { listUpcomingRides, type RideCard as Ride } from '@/lib/rideshare/store.ts';
import { DESTINATION_FILTERS, groupByDay, parseDestinationParam, type DestinationKey } from '@/lib/rideshare/trips.js';
import { dayHeading } from '@/lib/rideshare/format.js';
import { RideCard } from '@/components/rideshare/RideCard.tsx';
import { DestinationFilter } from '@/components/rideshare/DestinationFilter.tsx';
import { RideshareNav } from '@/components/rideshare/RideshareNav.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/rideshare/ui.tsx';
import styles from '@/components/rideshare/rideshare.module.css';

export const metadata: Metadata = { title: 'Rideshare' };

// Always rendered per request: it depends on who's signed in and on the time.
export const dynamic = 'force-dynamic';

type Loaded = { state: 'ok'; rides: Ride[] } | { state: 'signed-out' } | { state: 'error' };

async function load(to: DestinationKey | null, now: Date): Promise<Loaded> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    return { state: 'ok', rides: await listUpcomingRides(await getDb(), user, { now, to }) };
  } catch (e) {
    console.error('Loading /rideshare failed:', e);
    return { state: 'error' };
  }
}

export default async function RidesharePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const to = parseDestinationParam(query.to);
  const now = new Date();
  const result = await load(to, now);
  return (
    <div className="gso-container">
      <PageHeader
        title="Rideshare"
        lede="Share a ride to the airport, the city or Tahoe with classmates, and split the cost."
        actions={
          result.state === 'ok' ? (
            <Link href="/rideshare/new" className="gso-btn gso-btn--primary">
              <Plus aria-hidden="true" />
              Post a ride
            </Link>
          ) : undefined
        }
      />
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load rides">
          Try again in a minute.
          {process.env.NODE_ENV !== 'production' && ' (Dev: run npm run db:migrate, and check the terminal for the error.)'}
        </Alert>
      )}
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'ok' && (
        <div className="app-stack app-stack--tight">
          <RideshareNav current="list" />
          <DestinationFilter selected={to} />
          {result.rides.length === 0 ? (
            <Empty to={to} />
          ) : (
            <div className={styles.days}>
              {groupByDay(result.rides, now).map((day) => (
                <section key={day.date} className={styles.day} aria-labelledby={`day-${day.date}`}>
                  <h2 id={`day-${day.date}`} className="heading-2">
                    {dayHeading(day.date, now)}
                  </h2>
                  <div className="gso-grid gso-grid--3">
                    {day.trips.map((ride) => (
                      <RideCard key={ride.id} ride={ride} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Empty({ to }: { to: DestinationKey | null }) {
  const label = DESTINATION_FILTERS.find((f) => f.key === to)?.label;
  if (to) {
    return (
      <div className="gso-empty">
        <Car aria-hidden="true" />
        <h2 className="gso-empty__title">{to === 'other' ? 'No rides to other places yet' : `No rides to ${label} yet`}</h2>
        <p className="gso-empty__body">Going there? Post a ride and classmates can join you.</p>
        <div className="app-actions">
          <Link href="/rideshare" className="gso-btn gso-btn--secondary">
            See all rides
          </Link>
          <Link href="/rideshare/new" className="gso-btn gso-btn--secondary">
            Post a ride
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="gso-empty">
      <Car aria-hidden="true" />
      <h2 className="gso-empty__title">No rides yet</h2>
      <p className="gso-empty__body">Heading to SFO? Post a ride and split the cost.</p>
      <Link href="/rideshare/new" className="gso-btn gso-btn--secondary">
        Post a ride
      </Link>
    </div>
  );
}
