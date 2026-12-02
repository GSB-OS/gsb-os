// /marketplace/new: create a listing. Signed-in students only.

import type { Metadata } from 'next';
import styles from '@/components/marketplace/marketplace.module.css';
import { Crumbs } from '@/components/marketplace/Crumbs.tsx';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { ListingForm } from '@/components/marketplace/ListingForm.tsx';
import { getPhotoStore } from '@/lib/marketplace/photos.ts';
import { LIMITS } from '@/lib/marketplace/validation.js';
import { BusyNote } from '@/components/marketplace/BusyNote.tsx';

export const metadata: Metadata = { title: 'Create listing' };

export const dynamic = 'force-dynamic';

export default async function NewListingPage() {
  await requireUser('/marketplace/new');
  const photosMax = await getPhotoStore().photosPerListing();
  return (
    <div className="gso-container">
      <Crumbs trail={[{ href: '/marketplace', label: 'Marketplace' }]} current="Create listing" />
      <div className={`gso-pagehead ${styles.pageheadTight}`}>
        <div>
          <h1 className="gso-pagehead__title">Create listing</h1>
          <p className="gso-pagehead__lede">Classmates email you if they&apos;re interested. You meet up and pay outside GSB OS.</p>
        </div>
      </div>
      {photosMax < LIMITS.photosMax && <BusyNote photosMax={photosMax} />}
      <ListingForm photosMax={photosMax} />
    </div>
  );
}

