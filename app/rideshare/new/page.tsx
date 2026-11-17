// /rideshare/new: post a ride. Any signed-in student; the server action
// checks again, so this page's check is only a convenience.

import type { Metadata } from 'next';
import { currentUser } from '@/lib/rideshare/foundation.ts';
import { RideForm } from '@/components/rideshare/RideForm.tsx';
import { PageHeader, SignedOut } from '@/components/rideshare/ui.tsx';

export const metadata: Metadata = { title: 'Post a ride' };
export const dynamic = 'force-dynamic';

export default async function NewRidePage() {
  const user = await currentUser();
  return (
    <div className="gso-container">
      <PageHeader title="Post a ride" lede="You're in the ride as soon as you post it. Classmates join until it's full." />
      {user ? <RideForm /> : <SignedOut />}
    </div>
  );
}
