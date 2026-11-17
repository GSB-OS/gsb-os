# Events module: seed data

The five events the Events module contributes to the foundation seed script
(see "Seed data" in [`events.md`](events.md)). This is the content only; the
foundation owner adds it to the shared seed script once the `events` and
`event_signups` tables exist.

## Labeled as sample data

`seedEvents()` saves every seed event as clearly labeled sample data: the
title gets a "Sample: " prefix ("Sample: Pickup soccer") and the description
starts with "Sample event for trying out GSB OS. It isn't real." The tables
below give the titles and descriptions without the label. See
[`events-accessibility.md`](events-accessibility.md).

## How dates work

Every date is **relative to the day the seed runs**, so the calendar and the
home dashboard never look empty in a demo.

- `D+n` means the Pacific calendar date `n` days after the seed runs.
- Times are **Pacific wall-clock times**. Convert them with
  `pacificToUtc()` from `lib/events/calendar.js` (handles daylight saving), then
  store as `timestamptz`.
- All five events fall within the next 7 days, so they all show up in
  `getUpcomingEvents()` on the home dashboard.

```js
import { pacificDate, addDays, pacificToUtc } from '../lib/events/calendar.js';

const today = pacificDate(new Date());
const at = (n, hour, minute = 0) => pacificToUtc({ ...addDays(today, n), hour, minute });
// at(1, 18) → tomorrow at 6:00 pm Pacific, as a UTC Date
```

## People and groups it uses

From the foundation seed (exact names are whatever Yerbatyr's seed uses):

| Placeholder | Meaning |
|---|---|
| `leader` | A seeded user with role `group_leader`, organizer of events 2–5 |
| `admin` | One of the five admin accounts, organizer of event 1 |
| `club A`, `club B` | The two seeded groups |
| `s1` … `s5` | Seeded student accounts |

## The events

| # | Title | Category | Group | When (Pacific) | Location | Capacity | Status | Shows off |
|---|---|---|---|---|---|---|---|---|
| 1 | Finance core review session | academic | none | D+1, 6:00–8:00 pm | Knight Management Center, room 102 | 40 | scheduled | Event with no group; plenty of room |
| 2 | Pickup soccer | sports | club A | D+2, 4:00–5:30 pm | Roble Field | **2** | scheduled | **Full, with a waitlist** |
| 3 | Patio social | social | club B | D+4, 5:00–7:00 pm | Arbuckle patio | **none** | scheduled | **No capacity limit** |
| 4 | Consulting case practice | career | club A | D+5, 12:00–1:00 pm | Knight Management Center, room 210 | 12 | scheduled | Career category; leader's own event |
| 5 | Wine country day trip | social | club B | D+6, 10:00 am–5:00 pm | Meet at the GSB circle | 30 | **cancelled** | **Cancelled** event in "My events" |

Descriptions (short, no contact details):

1. "Group review before the midterm. Bring your questions on problem sets 3–5."
2. "Casual 5-a-side. All levels welcome, bring water."
3. "Drinks and snacks on the patio. Drop in any time."
4. "Practice a market-sizing case with a partner. Cases provided."
5. "Cancelled because of the weather forecast. We'll post a new date."

## Sign-ups

`created_at` values are spaced a minute apart in the order listed, so waitlist
order is fixed.

| Event | going | waitlist |
|---|---|---|
| 1. Finance review | s1, s2, s3 | |
| 2. Pickup soccer (capacity 2) | s1, s2 | s3 (position 1), s4 (position 2) |
| 3. Patio social | s1, s2, s3, s4, s5 | |
| 4. Case practice | s2 | |
| 5. Wine trip (cancelled) | s1, s4 | |

What this lets you demo:

- **s5** can sign up for soccer and lands on the waitlist at position 3.
- **s1** leaves soccer → **s3** is promoted to going automatically.
- **s4**'s "My events" shows going (social), waitlisted (soccer, position 2) and a cancelled event (wine trip).
- **leader** sees attendee names on events 2–5; **admin** sees them on all five;
  students see only counts.

## Data rules

- No phone numbers, home addresses or payment details anywhere: locations are
  campus rooms or venue names, descriptions have no contact details.
- No banner images in the seed (stretch item; they'd go to Vercel Blob, not the
  database).
