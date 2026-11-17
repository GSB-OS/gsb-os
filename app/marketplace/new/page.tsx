// /marketplace/new: create a listing. Signed-in students only.

import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/lib/marketplace/foundation.ts';
import { CreateListingForm } from '@/components/marketplace/CreateListingForm.tsx';

export const metadata: Metadata = { title: 'Create listing' };

export const dynamic = 'force-dynamic';

export default async function NewListingPage() {
  await requireUser('/marketplace/new');
  return (
    <div className="gso-container">
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">
            <Link href="/marketplace" className="gso-link">
              Marketplace
            </Link>
          </p>
          <h1 className="gso-pagehead__title">Create listing</h1>
          <p className="gso-pagehead__lede">Classmates email you if they&apos;re interested. You meet up and pay outside GSB OS.</p>
        </div>
      </div>
      <CreateListingForm />
    </div>
  );
}
