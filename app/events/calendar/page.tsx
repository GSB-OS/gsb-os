// /events/calendar: month view (?view=month&date=2026-11) and week view
// (?view=week&date=2026-11-09), with previous / next / today, Month and
// Week tabs, the source filter (?from=groups / ?from=stanford) and the
// category filter. All in the URL, so a view can be
// reloaded and shared. Signed-in students only.

import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { currentUser, getDb } from '@/lib/events/foundation.ts';
import { listEventsInRangeCapped, PAGE_SIZES, type EventListItem } from '@/lib/events/queries.ts';
import {
  addDays, dateKey, monthGrid, monthGridRange, pacificDate, parseDateParam, parseMonthParam, weekRange,
  type PlainDate,
} from '@/lib/events/calendar.js';
import { formatMonthYear, formatWeekRange } from '@/lib/events/format.js';
import { parseCategoryParam, type Category } from '@/lib/events/validation.js';
import { CategoryFilter } from '@/components/events/CategoryFilter.tsx';
import { OriginFilter } from '@/components/events/OriginFilter.tsx';
import { filteredEventsText, parseOriginParam, type Origin } from '@/lib/events/sources.js';
import { EventsNav } from '@/components/events/EventsNav.tsx';
import { MonthView, WeekView } from '@/components/events/Calendar.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/events/ui.tsx';

export const metadata: Metadata = { title: 'Calendar' };
export const dynamic = 'force-dynamic';

type View = 'month' | 'week';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function hrefWith(origin: Origin | null, view: View, date: string | null, category: Category | null): string {
  const q = new URLSearchParams({ view });
  if (date) q.set('date', date);
  if (category) q.set('category', category);
  if (origin) q.set('from', origin);
  return `/events/calendar?${q}`;
}

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

export default async function CalendarPage({ searchParams }: Props) {
  const q = await searchParams;
  const view: View = q.view === 'week' ? 'week' : 'month';
  const category = parseCategoryParam(q.category);
  const origin = parseOriginParam(q.from);
  /** A calendar link that keeps the source filter. */
  const href = (v: View, date: string | null, c: Category | null) => hrefWith(origin, v, date, c);
  const today = pacificDate(new Date());
  const todayKey = dateKey(today);

  // The period on screen, its query bounds, and where prev / next / the other tab go.
  let title: string;
  let range: { start: Date; end: Date };
  let prev: string, next: string, monthTab: string, weekTab: string, inPeriod: boolean;
  /** The date param for this period, kept when the category changes. */
  let periodKey: string;
  let weeks: ReturnType<typeof monthGrid> = [];
  let weekDays: PlainDate[] = [];
  let month = today.month;

  if (view === 'month') {
    const m = parseMonthParam(q.date) ?? { year: today.year, month: today.month };
    month = m.month;
    weeks = monthGrid(m.year, m.month);
    range = monthGridRange(m.year, m.month);
    title = formatMonthYear(m.year, m.month);
    const before = m.month === 1 ? { year: m.year - 1, month: 12 } : { year: m.year, month: m.month - 1 };
    const after = m.month === 12 ? { year: m.year + 1, month: 1 } : { year: m.year, month: m.month + 1 };
    prev = href('month', monthKey(before.year, before.month), category);
    next = href('month', monthKey(after.year, after.month), category);
    inPeriod = today.year === m.year && today.month === m.month;
    periodKey = monthKey(m.year, m.month);
    monthTab = href('month', periodKey, category);
    weekTab = href('week', inPeriod ? dateKey(today) : `${monthKey(m.year, m.month)}-01`, category);
  } else {
    const week = weekRange(parseDateParam(q.date) ?? today);
    weekDays = week.days;
    range = week;
    const monday = week.days[0];
    title = formatWeekRange(monday, week.days[6]);
    prev = href('week', dateKey(addDays(monday, -7)), category);
    next = href('week', dateKey(addDays(monday, 7)), category);
    inPeriod = week.days.some((d) => dateKey(d) === todayKey);
    periodKey = dateKey(monday);
    weekTab = href('week', periodKey, category);
    monthTab = href('month', monthKey(monday.year, monday.month), category);
  }
  const unit = view === 'month' ? 'month' : 'week';
  // "Nothing on in November 2026" / "Nothing on Nov 9–15, 2026"
  const inFor = view === 'month' ? 'in ' : '';

  // The calendar is paged by month or week; each view also has a cap.
  const limit = view === 'month' ? PAGE_SIZES.calendarMonth : PAGE_SIZES.calendarWeek;
  let result:
    | { state: 'ok'; events: EventListItem[]; truncated: boolean }
    | { state: 'signed-out' }
    | { state: 'error' };
  try {
    const user = await currentUser();
    if (user) {
      const { items, truncated } = await listEventsInRangeCapped(await getDb(), { ...range, category, origin, limit });
      result = { state: 'ok', events: items, truncated };
    } else {
      result = { state: 'signed-out' };
    }
  } catch (e) {
    console.error('Loading /events/calendar failed:', e);
    result = { state: 'error' };
  }

  return (
    <div className="gso-container">
      <PageHeader title="Calendar" lede="Events by day, in Pacific time." />
      {result.state === 'signed-out' && <SignedOut />}
      {result.state === 'error' && (
        <Alert variant="error" title="We couldn't load the calendar">
          Try again in a minute.
        </Alert>
      )}
      {result.state === 'ok' && (
        <div className="app-stack app-stack--tight">
          <EventsNav current="calendar" />
          <div className="app-cal-toolbar">
            <div className="gso-tabs">
              <Link href={monthTab} aria-current={view === 'month' ? 'page' : undefined}>
                Month
              </Link>
              <Link href={weekTab} aria-current={view === 'week' ? 'page' : undefined}>
                Week
              </Link>
            </div>
            <nav aria-label={`Change ${unit}`} className="app-actions">
              <Link href={prev} className="gso-btn gso-btn--secondary">
                Previous {unit}
              </Link>
              <Link
                href={href(view, null, category)}
                className="gso-btn gso-btn--secondary"
                aria-current={inPeriod ? 'date' : undefined}
              >
                Today
              </Link>
              <Link href={next} className="gso-btn gso-btn--secondary">
                Next {unit}
              </Link>
            </nav>
          </div>
          <OriginFilter selected={origin} hrefFor={(o) => hrefWith(o, view, periodKey, category)} />
          <CategoryFilter
            selected={category}
            hrefFor={(c) => href(view, periodKey, c)}
          />
          <h2 className="heading-2" aria-live="polite">
            {title}
          </h2>
          {result.truncated && (
            <Alert variant="info" title={`Showing the first ${limit} events this ${unit}`}>
              Filter by source or category to see the rest.
            </Alert>
          )}
          {result.events.length === 0 ? (
            <div className="gso-empty">
              <CalendarDays aria-hidden="true" />
              <p className="gso-empty__title">
                {category || origin
                  ? `No ${filteredEventsText(category, origin)} ${inFor}${title}`
                  : `Nothing on ${inFor}${title}`}
              </p>
              <p className="gso-empty__body">
                {category || origin
                  ? `Try other filters, or the next ${unit}.`
                  : `Try the next ${unit}, or browse all upcoming events.`}
              </p>
              <Link
                href={category || origin ? hrefWith(null, view, periodKey, null) : '/events'}
                className="gso-btn gso-btn--secondary"
              >
                {category || origin ? 'Show all events' : 'Browse upcoming events'}
              </Link>
            </div>
          ) : view === 'month' ? (
            <MonthView weeks={weeks} month={month} events={result.events} todayKey={todayKey} />
          ) : (
            <WeekView days={weekDays} events={result.events} todayKey={todayKey} />
          )}
        </div>
      )}
    </div>
  );
}
