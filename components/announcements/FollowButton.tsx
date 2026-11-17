// Follow or Unfollow a group. A plain form, so it works without JavaScript;
// the server action sends the student back to `back` with a notice.

import { followAction } from '@/lib/announcements/actions.ts';
import { SubmitButton } from './SubmitButton.tsx';

export function FollowButton({ groupId, groupName, following, back }: { groupId: number; groupName: string; following: boolean; back: string }) {
  return (
    <form action={followAction}>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="follow" value={following ? '0' : '1'} />
      <input type="hidden" name="back" value={back} />
      <SubmitButton
        className={`gso-btn gso-btn--sm ${following ? 'gso-btn--secondary' : 'gso-btn--primary'}`}
        pendingLabel={following ? 'Unfollowing…' : 'Following…'}
      >
        {following ? 'Unfollow' : 'Follow'}
        <span className="app-sr-only"> {groupName}</span>
      </SubmitButton>
    </form>
  );
}
