'use client';
// "Add to calendar" on the event page: a small menu with Google Calendar,
// Outlook.com (both open the provider's add-event page, pre-filled, in a new
// tab) and the .ics download for Apple Calendar and desktop Outlook. URLs come
// from lib/events/calendar-links.js on the server.
//
// A <details> disclosure, so it works without JavaScript. With it, the menu
// also closes on Escape (focus back on the button), on a click outside, and
// once an option is chosen.

import { useEffect, useRef } from 'react';
import { CalendarPlus, ChevronDown, Download, ExternalLink } from 'lucide-react';

export function AddToCalendar({ google, outlook, ics }: { google: string; outlook: string; ics: string }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const close = () => { menu.open = false; };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target || !menu.contains(target)) close();
      else if (target.closest('a')) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menu.open) {
        close();
        menu.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <details ref={ref} className="app-popover app-popover--start">
      <summary className="gso-btn gso-btn--secondary">
        <CalendarPlus aria-hidden="true" />
        Add to calendar
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="app-popover__panel app-calendar-menu">
        <ul className="app-calendar-menu__list">
          <li>
            <a href={google} className="gso-btn gso-btn--ghost" target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              Google Calendar
            </a>
          </li>
          <li>
            <a href={outlook} className="gso-btn gso-btn--ghost" target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              Outlook.com
            </a>
          </li>
          <li>
            <a href={ics} className="gso-btn gso-btn--ghost" download>
              <Download aria-hidden="true" />
              Download .ics (Apple, Outlook)
            </a>
          </li>
        </ul>
        <p className="body-sm app-popover__note">Google Calendar and Outlook.com open in a new tab.</p>
      </div>
    </details>
  );
}
