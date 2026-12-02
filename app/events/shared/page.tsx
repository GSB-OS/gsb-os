// /events/shared: an admin pastes events from CareerHub or MBA blasts
// (lib/events/shared-events.ts). The action checks the role again.

import type { Metadata } from 'next';
import { currentUser } from '@/lib/events/foundation.ts';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';
import { ShareEventsForm } from '@/components/events/ShareEventsForm.tsx';

export const metadata: Metadata = { title: 'Share events' };
export const dynamic = 'force-dynamic';

export default async function ShareEventsPage() {
  const user = await currentUser().catch(() => null);
  return (
    <div className="gso-container">
      <PageHeader
        title="Share events"
        lede="Add events from CareerHub or an MBA blast. They show on Events with who posted them, and students register where the event says."
      />
      {!user && <SignedOut />}
      {user && user.role !== 'admin' && <Alert variant="info" title="Only admins can share events for now." />}
      {user?.role === 'admin' && <ShareEventsForm />}
    </div>
  );
}
