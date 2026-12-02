// /events/share: any signed-in student shares an event they saw in an MBA
// blast or on CareerHub (lib/events/share-event.ts).

import type { Metadata } from 'next';
import { currentUser } from '@/lib/events/foundation.ts';
import { PageHeader, SignedOut } from '@/components/events/ui.tsx';
import { ShareEventForm } from '@/components/events/ShareEventForm.tsx';

export const metadata: Metadata = { title: 'Share an event' };
export const dynamic = 'force-dynamic';

export default async function ShareAnEventPage() {
  const user = await currentUser().catch(() => null);
  return (
    <div className="gso-container">
      <PageHeader
        title="Share an event"
        lede="Saw an event in an MBA blast, on CareerHub or somewhere else? Add it so classmates see it on Events. Your name is shown as the person who shared it."
      />
      {user ? <ShareEventForm /> : <SignedOut />}
    </div>
  );
}
