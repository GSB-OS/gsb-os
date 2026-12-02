# User test: Event page (`/events/[id]`)

Session overview and site-wide feedback: [`README.md`](README.md).

| | |
|---|---|
| Date | 2026-11-17 |
| Tester (first name only; not in our team) | Yotam |
| Run by | Alejandro |
| Device and browser | Windows laptop; browser not recorded |

## What he did

1. On an imported event, went on to the GSB website to register.
2. Used Add to calendar → Google Calendar (see
   [`add-to-calendar.md`](add-to-calendar.md)).
3. Looked for a way back to the events and found only the link at the bottom.

## What worked

- Clicking an imported event took him to the GSB website to register, which
  he liked.

## What confused him

- The only "back" link on the event page is at the bottom. He wants one at
  the top too.
- At half-screen width (about 950 px) the site gets disorganized (his
  summary of the whole site).

## His exact quotes about this feature

None recorded word for word. The back-link and half-screen points above are
paraphrased from the session notes.

## Changes made

- **"Back to events" link with an arrow at the top**, above the event title.
  The bottom link stays. Why: the only way back was at the bottom of the
  page, which he had to scroll to find.
- **Both back links return to the view he came from, with its filters.**
  Links from the list, the calendar and My events now carry that view in
  `?back=`, and the event page reads it (`lib/events/backlink.js`). The link
  text says where it goes: "Back to events", "Back to calendar" (same month or
  week, same filters) or "Back to My events". Opening an event page directly
  goes back to the upcoming list. Signing up, leaving and the confirm steps
  keep `?back` too, so the link still works after those actions. Only our own
  Events views and their known filters are accepted, so `?back` can't send
  anyone to another site. Why: going back to an unfiltered list would lose
  his place.
- **Two columns from 768 px instead of 992 px.** Below 992 px, which covers a
  half-screen laptop window, the sign-up or registration panel used to
  stretch across the whole page under the details. It now sits in the right
  column from 768 px up. Checked at 768, 900, 950, 1000 and 1280 px, for an
  event created here and an imported one. Why: half-screen width was one of
  his main complaints.
- Not changed here: the shared header is wider than the window at 768 px and
  crowds the account menu at 900–950 px. That's filed as an issue for the
  header's owner.
