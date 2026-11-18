# Events user test: 2026-11-17

One session with a tester **outside our team**, run by Alejandro. One notes
file per Events feature the tester touched:

| Feature | Notes file |
|---|---|
| Upcoming events list | [`events-list.md`](events-list.md) |
| Event page | [`event-page.md`](event-page.md) |
| Calendar (month and week views) | [`calendar.md`](calendar.md) |
| Add to calendar | [`add-to-calendar.md`](add-to-calendar.md) |

| | |
|---|---|
| Date | 2026-11-17 |
| Tester (first name only; not in our team) | Yotam |
| Run by | Alejandro |
| Device and browser | Windows laptop (he snapped the window with Windows + Left); browser not recorded |

## Feedback about the whole site, not one Events feature

These are outside Events, so they're GitHub issues for the owners rather
than Events changes:

- **Half-screen window.** With the window snapped to half the screen
  (Windows + Left, about 950 px wide) the site gets disorganized. In our
  check afterwards, the shared header is the part that breaks at these
  widths: see [`event-page.md`](event-page.md#changes-made) for the Events
  side and the issue for the header.
- **Sticky header.** He wants the top header to stay fixed while scrolling,
  so he can switch tabs without scrolling back up.
- **The name "GSB OS".** He finds it unclear. His words: "not everyone knows
  what OS means". He suggests "GSB Operating System".
- **Empty tabs.** Many tabs are still empty.

Issues filed: see the links in the PR "Events: fixes from user testing".
