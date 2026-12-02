// /marketplace/[id]/edit: the seller edits their listing. Anyone else is sent
// back to the listing page; updateListing checks again on the server.

import type { Metadata } from 'next';
import styles from '@/components/marketplace/marketplace.module.css';
import { Crumbs } from '@/components/marketplace/Crumbs.tsx';
import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore } from '@/lib/marketplace/store.ts';
import { availablePhotos, getPhotoStore } from '@/lib/marketplace/photos.ts';
import { LIMITS } from '@/lib/marketplace/validation.js';
import { BusyNote } from '@/components/marketplace/BusyNote.tsx';
import { isSeller } from '@/lib/marketplace/permissions.js';
import { ListingForm } from '@/components/marketplace/ListingForm.tsx';

export const metadata: Metadata = { title: 'Edit listing' };

export const dynamic = 'force-dynamic';

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/marketplace/${id}/edit`);
  const listing = /^\d{1,9}$/.test(id) ? await getListingStore().get(Number(id)) : null;
  if (!listing) notFound();
  if (!isSeller(user, listing)) redirect(`/marketplace/${listing.id}?done=not-allowed`);
  // A listing that already has more photos than today's cap keeps them (updateListing).
  const photosMax = Math.max(await getPhotoStore().photosPerListing(), listing.photoUrls.length);

  return (
    <div className="gso-container">
      <Crumbs
        trail={[
          { href: '/marketplace', label: 'Marketplace' },
          { href: `/marketplace/${listing.id}`, label: listing.title },
        ]}
        current="Edit"
      />
      <div className={`gso-pagehead ${styles.pageheadTight}`}>
        <div>
          <h1 className="gso-pagehead__title">Edit listing</h1>
        </div>
      </div>
      {photosMax < LIMITS.photosMax && <BusyNote photosMax={photosMax} />}
      <ListingForm
        photosMax={photosMax}
        listing={{
          id: listing.id,
          title: listing.title,
          description: listing.description,
          category: listing.category,
          priceCents: listing.priceCents,
          photoUrls: availablePhotos(listing.photoUrls),
        }}
      />
    </div>
  );
}
