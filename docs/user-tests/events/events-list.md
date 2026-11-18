# User test: Upcoming events list (`/events`)

Session overview and site-wide feedback: [`README.md`](README.md).

| | |
|---|---|
| Date | 2026-11-17 |
| Tester (first name only; not in our team) | Yotam |
| Run by | Alejandro |
| Device and browser | Windows laptop; browser not recorded |

## What he did

1. Clicked an event imported from the GSB website, which took him on to the
   GSB website to register.
2. Snapped the window to half the screen (Windows + Left, about 950 px wide)
   while using the site.

The notes don't record his exact path through the list.

## What worked

- He liked that clicking an imported event takes him to the GSB website to
  register.

## What confused him

- At half-screen width the site gets disorganized (his summary of the whole
  site, not one page). On the list page itself our follow-up check found only
  the shared header breaking (see "Changes made").
- Many tabs are still empty (site-wide; see [`README.md`](README.md)).

## His exact quotes about this feature

None recorded for the list itself.

## Changes made

- **Back links keep the list's filters.** Opening an event from the list now
  remembers the list's category, source filter and page, and the event page's
  "Back to events" links return there (details in
  [`event-page.md`](event-page.md#changes-made)). Why: he needed a way back
  from the event page, and coming back to an unfiltered list would lose his
  place.
- **Half-screen check.** We checked `/events` at 768, 900, 950, 1000 and
  1280 px. The cards, filters and pagination fit at every width, so no
  Events change was needed here. The shared header is wider than the window
  at 768 px and crowds the account menu at 900–950 px. That is an issue for
  the header's owner, not an Events change.
