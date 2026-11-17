// /events/group-leaders: admins choose which group leaders lead which groups
// (SA-16, issue #56). A group leader can host events only under the groups
// they lead. Everyone else sees that this page is for admins.

import type { Metadata } from 'next';
import Link from 'next/link';
import { Users } from 'lucide-react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { LEADER_MESSAGES, leaderCandidates, listLeaderships, type Leadership } from '@/lib/events/group-leaders.ts';
import { addGroupLeaderAction, removeGroupLeaderAction } from '@/lib/events/actions.ts';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';
import { FocusOnArrival } from '@/components/events/FocusOnArrival.tsx';
import { SubmitButton } from '@/components/events/SubmitButton.tsx';

export const metadata: Metadata = { title: 'Group leaders' };
export const dynamic = 'force-dynamic';

type Loaded =
  | { state: 'ok'; leaderships: Leadership[]; candidates: { id: number; name: string }[] }
  | { state: 'signed-out' }
  | { state: 'not-allowed' }
  | { state: 'error' };

async function load(): Promise<Loaded> {
  try {
    const user = await currentUser();
    if (!user) return { state: 'signed-out' };
    if (user.role !== 'admin') return { state: 'not-allowed' };
    const db = await getDb();
    return { state: 'ok', leaderships: await listLeaderships(db), candidates: await leaderCandidates(db) };
  } catch (e) {
    console.error('Loading /events/group-leaders failed:', e instanceof Error ? e.message : e);
    return { state: 'error' };
  }
}

const NOTICES: Record<string, { variant: 'success' | 'error'; title: string; body?: string }> = {
  added: { variant: 'success', title: 'Group leader added', body: 'They can now host events under that group.' },
  removed: {
    variant: 'success',
    title: 'Group leader removed',
    body: 'Their existing events keep the group. New events need another group, or none.',
  },
  choose_both: { variant: 'error', title: 'Choose a group and a group leader, then try again.' },
  failed: { variant: 'error', title: "We couldn't save that change", body: 'Try again in a minute.' },
  ...Object.fromEntries(Object.entries(LEADER_MESSAGES).map(([k, title]) => [k, { variant: 'error' as const, title }])),
};

export default async function GroupLeadersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const notice = typeof query.notice === 'string' && Object.hasOwn(NOTICES, query.notice) ? NOTICES[query.notice] : null;
  const result = await load();
  return (
    <div className="gso-container">
      <PageHeader title="Group leaders" lede="Group leaders can host events only under the groups they lead." />
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'not-allowed' && <Alert variant="info" title={LEADER_MESSAGES.cannot_assign} />}
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load group leaders">
          Try again in a minute.
        </Alert>
      )}
      {result.state === 'ok' && (
        <div className="app-stack">
          {notice && (
            <FocusOnArrival>
              <Alert variant={notice.variant} title={notice.title}>
                {notice.body}
              </Alert>
            </FocusOnArrival>
          )}

          <section className="app-section" aria-labelledby="add-leader">
            <h2 id="add-leader" className="heading-2">
              Add a group leader
            </h2>
            {result.candidates.length === 0 ? (
              <p className="gso-help">No one has the group leader role yet.</p>
            ) : (
              <form action={addGroupLeaderAction} className="app-form">
                <div className="gso-field">
                  <label className="gso-label" htmlFor="groupId">
                    Group
                  </label>
                  <select id="groupId" name="groupId" className="gso-select" defaultValue="" required>
                    <option value="" disabled>
                      Choose a group
                    </option>
                    {result.leaderships.map(({ group }) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="gso-field">
                  <label className="gso-label" htmlFor="userId">
                    Group leader
                  </label>
                  <select id="userId" name="userId" className="gso-select" defaultValue="" required aria-describedby="userId-help">
                    <option value="" disabled>
                      Choose a group leader
                    </option>
                    {result.candidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <p className="gso-help" id="userId-help">
                    Everyone with the group leader role.
                  </p>
                </div>
                <div className="app-actions">
                  <SubmitButton className="gso-btn gso-btn--primary" pendingLabel="Adding…">
                    Add leader
                  </SubmitButton>
                </div>
              </form>
            )}
          </section>

          <section className="app-section" aria-labelledby="by-group">
            <h2 id="by-group" className="heading-2">
              Leaders by group
            </h2>
            {result.leaderships.length === 0 ? (
              <div className="gso-empty">
                <Users aria-hidden="true" />
                <h3 className="gso-empty__title">No groups yet</h3>
                <p className="gso-empty__body">Groups are set up by the foundation.</p>
              </div>
            ) : (
              result.leaderships.map(({ group, leaders }) => (
                <div key={group.id} className="app-section">
                  <h3 className="heading-3">{group.name}</h3>
                  {leaders.length === 0 ? (
                    <p className="gso-help">No leaders yet. Only admins can host events under this group.</p>
                  ) : (
                    <ul className="app-list app-stack--tight">
                      {leaders.map((leader) => (
                        <li key={leader.id} className="app-actions">
                          <span>{leader.name}</span>
                          <form action={removeGroupLeaderAction}>
                            <input type="hidden" name="groupId" value={group.id} />
                            <input type="hidden" name="userId" value={leader.id} />
                            <SubmitButton className="gso-btn gso-btn--secondary" pendingLabel="Removing…">
                              <span>
                                Remove leader<span className="app-sr-only">: {leader.name}, {group.name}</span>
                              </span>
                            </SubmitButton>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </section>

          <p className="app-backlink">
            <Link href="/events" className="gso-link">
              Back to all events
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
