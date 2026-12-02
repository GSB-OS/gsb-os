// Shown above the listing form while the month's photo budget is half used
// and new listings get fewer photos (lib/marketplace/limits.js, photosPerListing).

import { Info } from 'lucide-react';
import { LIMITS } from '@/lib/marketplace/validation.js';
import styles from './marketplace.module.css';

export function BusyNote({ photosMax }: { photosMax: number }) {
  return (
    <div className={`gso-alert gso-alert--info ${styles.busyNote}`}>
      <Info aria-hidden="true" />
      <div>
        <p className="gso-alert__title">Up to {photosMax} photos per listing for now</p>
        <p className="gso-alert__body">
          Lots of classmates are posting this month, so new listings can have {photosMax} photos instead of{' '}
          {LIMITS.photosMax} until things quiet down.
        </p>
      </div>
    </div>
  );
}
