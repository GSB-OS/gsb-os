// The star that saves an event to My events (lib/events/saves.ts). A form
// with a server action, so it works without JavaScript; the page re-renders
// in place. `icon`: the round star in an event card's corner, named after the
// event and marked pressed when saved. `full`: "Save" / "Saved" on the event page.

import { Star } from 'lucide-react';
import { toggleSaveAction } from '@/lib/events/actions.ts';

export function SaveButton({
  eventId,
  title,
  saved,
  back,
  variant,
}: {
  eventId: number;
  title: string;
  saved: boolean;
  /** The Events view the page was opened from, for the event page's notice if saving is refused. */
  back?: string;
  variant: 'icon' | 'full';
}) {
  const icon = <Star aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />;
  return (
    <form action={toggleSaveAction} className={variant === 'icon' ? 'app-save app-save--icon' : 'app-save'}>
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="save" value={saved ? '0' : '1'} />
      {back && <input type="hidden" name="back" value={back} />}
      {variant === 'icon' ? (
        <button type="submit" className="app-star" aria-label={`Save ${title}`} aria-pressed={saved} title={saved ? 'Saved' : 'Save'}>
          {icon}
        </button>
      ) : (
        <button type="submit" className="gso-btn gso-btn--secondary">
          {icon}
          {saved ? 'Saved' : 'Save'}
        </button>
      )}
    </form>
  );
}
