// The groups directory on /announcements: every group with its follower
// count, a link to its announcements, and Follow or Unfollow. Plain forms
// posting to server actions, so it works without JavaScript.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Users } from 'lucide-react';
import { followAction, unfollowAction } from '@/lib/announcements/actions.ts';
import type { DirectoryGroup } from '@/lib/announcements/queries.ts';
import { formatFollowers } from '@/lib/announcements/format.ts';
import { EmptyState } from './ui.tsx';

export function GroupDirectory({
  groups,
  returnTo,
  notice,
}: {
  groups: DirectoryGroup[];
  returnTo: string;
  /** The result of the last Follow or Unfollow, shown here because the page scrolls to this section. */
  notice?: ReactNode;
}) {
  return (
    <section className="app-section" aria-labelledby="groups">
      <h2 id="groups" className="heading-2">
        Groups
      </h2>
      <p className="gso-help">Follow a group to see its announcements in your feed and on Home.</p>
      {notice}
      {groups.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden="true" />}
          title="No groups yet"
          body="When admins add clubs and other groups, you can follow them here."
        />
      ) : (
        <ul className="app-plainlist app-plainlist--tight">
          {groups.map((g) => (
            <li key={g.id} className="app-group-row">
              <div className="app-group-row__name">
                <Link href={`/announcements?view=all&group=${g.slug}`} className="gso-link">
                  {g.name}
                </Link>
                <span className="gso-card__meta app-tabular">{formatFollowers(g.followers)}</span>
              </div>
              <div className="app-actions">
                {g.following && <span className="gso-chip gso-chip--success gso-chip--plain">Following</span>}
                <form action={g.following ? unfollowAction : followAction}>
                  <input type="hidden" name="groupId" value={g.id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <button
                    type="submit"
                    className={`gso-btn gso-btn--sm ${g.following ? 'gso-btn--ghost' : 'gso-btn--secondary'}`}
                    aria-label={`${g.following ? 'Unfollow' : 'Follow'} ${g.name}`}
                  >
                    {g.following ? 'Unfollow' : 'Follow'}
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
