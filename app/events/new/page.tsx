// /events/new: create an event. Group leaders and admins only; the server
// action checks again, so hiding the form is only a convenience.

import type { Metadata } from 'next';
import { currentUser, getDb, type Group } from '@/lib/events/foundation.ts';
import { hostGroupsFor } from '@/lib/events/group-leaders.ts';
import { canCreateEvent } from '@/lib/events/signups.js';
import { REFUSALS } from '@/lib/events/mutations.ts';
import { EventForm } from '@/components/events/EventForm.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';

export const metadata: Metadata = { title: 'Create event' };
export const dynamic = 'force-dynamic';

type Loaded = { state: 'ok'; groups: Group[]; isLeader: boolean } | { state: 'signed-out' } | { state: 'not-allowed' } | { state: 'error' };

async function load(): Promise<Loaded> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    if (!canCreateEvent(user)) return { state: 'not-allowed' };
    return { state: 'ok', groups: await hostGroupsFor(await getDb(), user), isLeader: user.role === 'group_leader' };
  } catch (e) {
    console.error('Loading /events/new failed:', e);
    return { state: 'error' };
  }
}

export default async function NewEventPage() {
  const result = await load();
  return (
    <div className="gso-container">
      <PageHeader title="Create event" lede="Students can sign up as soon as it's created." />
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'not-allowed' && <Alert variant="info" title={REFUSALS.cannot_create} />}
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load this page">
          Try again in a minute.
        </Alert>
      )}
      {result.state === 'ok' && (
        <EventForm
          mode="create"
          groups={result.groups}
          groupHelp={result.isLeader ? 'Only groups you lead are listed. An admin can add you to a group.' : undefined}
          backHref="/events"
          initial={{ title: '', description: '', category: '', groupId: '', location: '', startsAt: '', endsAt: '', capacity: '' }}
        />
      )}
    </div>
  );
}
