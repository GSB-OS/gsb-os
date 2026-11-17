// /events/[id]/edit: edit or cancel an event. The organizer (a group
// leader) or an admin; the server actions check again.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, getDb, type Group } from '@/lib/events/foundation.ts';
import { hostGroupsFor } from '@/lib/events/group-leaders.ts';
import { getEventDetail, type EventDetail } from '@/lib/events/queries.ts';
import { parseEventId, REFUSALS } from '@/lib/events/mutations.ts';
import { cancelEventAction } from '@/lib/events/actions.ts';
import { isImported } from '@/lib/events/sources.js';
import { toDateTimeLocal } from '@/lib/events/calendar.js';
import { EventForm } from '@/components/events/EventForm.tsx';
import { SubmitButton } from '@/components/events/SubmitButton.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';

export const metadata: Metadata = { title: 'Edit event' };
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Loaded =
  | { state: 'ok'; event: EventDetail; groups: Group[]; isLeader: boolean }
  | { state: 'signed-out' }
  | { state: 'missing' }
  | { state: 'error' };

async function load(id: number | null): Promise<Loaded> {
  if (id === null) return { state: 'missing' };
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    const db = await getDb();
    const event = await getEventDetail(db, id, user, { now: new Date() });
    if (!event) return { state: 'missing' };
    return {
      state: 'ok',
      event,
      groups: await hostGroupsFor(db, user, { keep: event.groupId }),
      isLeader: user.role === 'group_leader',
    };
  } catch (e) {
    console.error(`Loading /events/${id}/edit failed:`, e);
    return { state: 'error' };
  }
}

export default async function EditEventPage({ params, searchParams }: Props) {
  const result = await load(parseEventId((await params).id));
  if (result.state === 'missing') notFound();
  const confirmCancel = (await searchParams).confirm === 'cancel';

  if (result.state !== 'ok') {
    return (
      <div className="gso-container">
        <PageHeader title="Edit event" />
        {result.state === 'signed-out' ? (
          <SignedOut />
        ) : (
          <Alert variant="error" title="We couldn't load this event">
            Try again in a minute.
          </Alert>
        )}
      </div>
    );
  }

  const { event, groups, isLeader } = result;
  const back = `/events/${event.id}`;
  const refusal = isImported(event.source)
    ? REFUSALS.imported
    : !event.canManage
      ? REFUSALS.cannot_manage
      : !event.open.ok
        ? REFUSALS[event.open.reason === 'cancelled' ? 'edit_cancelled' : 'edit_started']
        : null;

  return (
    <div className="gso-container">
      <PageHeader title="Edit event" lede={event.title} />
      {refusal ? (
        <div className="app-stack">
          <Alert variant="info" title={refusal} />
          <p className="app-backlink">
            <Link href={back} className="gso-link">
              Back to event
            </Link>
          </p>
        </div>
      ) : (
        <div className="app-stack">
          <EventForm
            mode="edit"
            eventId={event.id}
            groups={groups}
            groupHelp={isLeader ? 'Only groups you lead are listed. An admin can add you to a group.' : undefined}
            backHref={back}
            initial={{
              title: event.title,
              description: event.description ?? '',
              category: event.category,
              groupId: event.groupId === null ? '' : String(event.groupId),
              location: event.location ?? '',
              startsAt: toDateTimeLocal(event.startsAt),
              endsAt: toDateTimeLocal(event.endsAt),
              capacity: event.capacity === null ? '' : String(event.capacity),
            }}
          />

          <section className="app-section" aria-labelledby="cancel">
            <h2 id="cancel" className="heading-2">
              Cancel this event
            </h2>
            {confirmCancel ? (
              <>
                <p>
                  Cancel {event.title}? Everyone signed up will see it as cancelled, and no one else can sign up.
                  This can&apos;t be undone.
                </p>
                <div className="app-actions">
                  <form action={cancelEventAction}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <SubmitButton className="gso-btn gso-btn--danger" pendingLabel="Cancelling…">
                      Cancel event
                    </SubmitButton>
                  </form>
                  <Link href={`${back}/edit`} className="gso-btn gso-btn--secondary">
                    Keep event
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="gso-help">Sign-ups are kept, so students see the event as cancelled.</p>
                <div className="app-actions">
                  <Link href={`${back}/edit?confirm=cancel#cancel`} className="gso-btn gso-btn--danger">
                    Cancel event
                  </Link>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
