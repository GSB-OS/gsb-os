// /marketplace/[id]/edit: the seller edits their listing. Anyone else is sent
// back to the listing page; updateListing checks again on the server.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { getListingStore } from '@/lib/marketplace/store.ts';
import { availablePhotos } from '@/lib/marketplace/photos.ts';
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

  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">
            <Link href="/marketplace" className="gso-link">
              Marketplace
            </Link>
            {' · '}
            <Link href={`/marketplace/${listing.id}`} className="gso-link">
              {listing.title}
            </Link>
          </p>
          <h1 className="gso-pagehead__title">Edit listing</h1>
        </div>
      </div>
      <ListingForm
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
