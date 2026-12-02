// One ride in a grid, in the Card pattern for Rideshare
// (design-system/components/Card.md): a route line from where it leaves to the ride title,
// "date and time · who", then seats left and the fare share. The whole card
// links to the ride page.

import Link from 'next/link';
import type { RideCard as Ride } from '@/lib/rideshare/store.ts';
import { dollars, farePerPerson, seatsText } from '@/lib/rideshare/trips.js';
import { SEP, formatWhen, rideBy, rideTitle } from '@/lib/rideshare/format.js';
import styles from './rideshare.module.css';

/** `headingLevel`: 3 when the grid sits under a section heading (a day, or My rides). */
export function RideCard({ ride, headingLevel = 3 }: { ride: Ride; headingLevel?: 2 | 3 }) {
  const Title = headingLevel === 2 ? 'h2' : 'h3';
  const each = ride.estTotalFareCents === null ? null : farePerPerson(ride.estTotalFareCents, Math.max(ride.memberCount, 1));
  return (
    <Link href={`/rideshare/${ride.id}`} className="gso-card">
      {/* A route line: a hollow dot at the start, a filled accent dot at the destination. */}
      <div className={styles.route}>
        <span className={styles.from}>From {ride.originArea}</span>
        <div className={styles.to}>
          <Title className="gso-card__title">{rideTitle(ride)}</Title>
        </div>
      </div>
      <p className="gso-card__meta">
        {formatWhen(ride.departAt, ride.flexMinutes)}
        {SEP}
        {rideBy(ride)}
      </p>
      <div className="gso-card__footer">
        <SeatsChip ride={ride} />
        {ride.mine === 'organizer' && <span className="gso-chip gso-chip--info gso-chip--plain">You posted</span>}
        {ride.mine === 'member' && <span className="gso-chip gso-chip--info gso-chip--plain">You&apos;re in</span>}
        {each !== null && <p className="gso-card__meta app-tabular">About {dollars(each)} each</p>}
      </div>
    </Link>
  );
}

/** "2 of 4 seats left" (Positive), "Full" or "Closed" (Neutral), per Chip.md. */
export function SeatsChip({ ride }: { ride: Pick<Ride, 'status' | 'memberCount' | 'maxPeople'> }) {
  if (ride.status === 'closed') return <span className="gso-chip gso-chip--muted gso-chip--plain">Closed</span>;
  const full = ride.memberCount >= ride.maxPeople;
  return <span className={`gso-chip ${full ? 'gso-chip--muted' : 'gso-chip--success'} gso-chip--plain app-tabular`}>{seatsText(ride.memberCount, ride.maxPeople)}</span>;
}
