// Month and week views for /events/calendar, from calendar.js grids. Each
// event sits on the Pacific day it starts (pacificDateKey) and links to its
// page. Category always shows as a chip with its name, never a color alone.
//
// Month: a table from 880px up (a half-screen laptop window still gets it);
// below that, a list of the days that have events, so nothing gets squeezed
// into narrow columns. Week: seven columns from 992px up, stacked days below.

import Link from 'next/link';
import { dateKey, groupByPacificDay, type GridDay, type PlainDate } from '@/lib/events/calendar.js';
import { formatPlainDate, formatTime, isAllDay } from '@/lib/events/format.js';
import type { EventListItem } from '@/lib/events/queries.ts';
import { CategoryChip } from './ui.tsx';
import { eventHref } from '@/lib/events/backlink.js';

const WEEKDAYS = [
  ['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'], ['Thu', 'Thursday'],
  ['Fri', 'Friday'], ['Sat', 'Saturday'], ['Sun', 'Sunday'],
] as const;

/** `back`: the calendar view on screen, so the event page's back link returns to it. */
function CalendarEvent({ event, back }: { event: EventListItem; back: string }) {
  return (
    <li>
      <Link href={eventHref(event.id, back)} className="app-cal-event">
        <span className="app-chips">
          <CategoryChip category={event.category} />
          {event.status === 'cancelled' && <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>}
        </span>
        <span className="caption app-cal-event__time app-tabular">{isAllDay(event.startsAt, event.endsAt) ? 'All day' : formatTime(event.startsAt)}</span>
        <span className="label app-cal-event__title">{event.title}</span>
      </Link>
    </li>
  );
}

function EventList({ events, back }: { events: EventListItem[]; back: string }) {
  return (
    <ul className="app-cal-events">
      {events.map((e) => (
        <CalendarEvent key={e.id} event={e} back={back} />
      ))}
    </ul>
  );
}

export function MonthView({
  weeks,
  month,
  events,
  todayKey,
  back,
}: {
  weeks: GridDay[][];
  month: number;
  events: EventListItem[];
  todayKey: string;
  back: string;
}) {
  const days = groupByPacificDay(events);
  const listDays = weeks.flat().filter((d) => d.inMonth && days.has(d.key));
  return (
    <>
      <table className="app-month">
        <thead>
          <tr>
            {WEEKDAYS.map(([short, long]) => (
              <th key={short} scope="col" className="label">
                <abbr title={long}>{short}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].key}>
              {week.map((d) => (
                <td
                  key={d.key}
                  className={d.inMonth ? undefined : 'app-month__outside'}
                  aria-current={d.key === todayKey ? 'date' : undefined}
                >
                  <p className="label app-month__day app-tabular">
                    <span className="app-sr-only">{formatPlainDate(d)}</span>
                    <span aria-hidden="true">{d.month === month ? d.day : formatPlainDate(d).split(', ')[1]}</span>
                    {d.key === todayKey && <span className="app-today">Today</span>}
                  </p>
                  {days.has(d.key) && <EventList events={days.get(d.key)!} back={back} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ol className="app-daylist">
        {listDays.map((d) => (
          <li key={d.key} className="app-section" aria-current={d.key === todayKey ? 'date' : undefined}>
            <h3 className="heading-3">
              {formatPlainDate(d)}
              {d.key === todayKey && <span className="app-today">Today</span>}
            </h3>
            <EventList events={days.get(d.key)!} back={back} />
          </li>
        ))}
      </ol>
    </>
  );
}

export function WeekView({
  days: week,
  events,
  todayKey,
  back,
}: {
  days: PlainDate[];
  events: EventListItem[];
  todayKey: string;
  back: string;
}) {
  const days = groupByPacificDay(events);
  return (
    <ol className="app-week">
      {week.map((d) => {
        const key = dateKey(d);
        return (
          <li key={key} className="app-week__day" aria-current={key === todayKey ? 'date' : undefined}>
            <h3 className="heading-3">
              {formatPlainDate(d)}
              {key === todayKey && <span className="app-today">Today</span>}
            </h3>
            {days.has(key) ? <EventList events={days.get(key)!} back={back} /> : <p className="gso-help">No events</p>}
          </li>
        );
      })}
    </ol>
  );
}
