# User test: Browse and join a ride

> Fill this in during the test. Write what happened, not what you think it means; save
> conclusions for "What we learned". A photo of handwritten notes is fine: put it next to
> this file and link it here.

**Task, as given to the tester (word for word):** "You're flying out of SFO tomorrow morning. Find someone to share a ride with and get yourself a seat."

**Setup:** Signed in as a student who isn't in any ride, on Home (`/`). Sample data from `npm run rideshare:seed`.

| | |
|---|---|
| Date | 2026-11-17 |
| Tester (first name, or "MBA1 student", "non-MBA friend"; not in our team) | GSB student |
| Run by | Wakaba |
| Device and browser | Mac (browser not recorded) |
| Finished the task? (yes / with help / no) | Yes |
| Time taken | 5 minutes |

## Path they took

1. Not recorded.

## Where they paused, clicked the wrong thing or backed up

-

## Moments I wanted to explain (each one is a bug)

-

## What to watch for

- [ ] Did they find Rideshare from the nav?
- [ ] Did they use the destination filter, or scroll?
- [ ] Did they understand "2 of 4 seats left" and the fare line?
- [ ] Did they notice the confirmation ("You're in") and that riders can now see their email?

## Exit interview

- **What did you expect to happen when you clicked Join ride?**
  -
- **Who do you think can see your email now?**
  -
- **Was anything on the ride page confusing or missing?**
  -
- **Anything else you'd change?**
  - Wanted emoji icons next to SFO, SJC and OAK in the destination filter, so it's clear they're airports, plus a bridge icon for San Francisco and a canoe icon for Tahoe.

## What we learned

- The airport codes on their own (SFO, SJC, OAK) didn't read as airports to this tester.

## What we changed (issue and PR links)

- Issue [#98](https://github.com/GSB-OS/gsb-os/issues/98): each destination filter button now has an icon before its label: a plane for SFO, SJC and OAK, a bridge for San Francisco, a kayak for Tahoe and a map pin for Other. We used Lucide icons rather than the emoji the tester suggested, because the design system doesn't allow emoji as icons (`design-system/README.md`, "Iconography"); Lucide has no canoe, so Tahoe uses its kayak. Change in `components/rideshare/DestinationFilter.tsx`, PR [#87](https://github.com/GSB-OS/gsb-os/pull/87).

---

# Second test: Browse and join a ride

Same task and setup as above.

| | |
|---|---|
| Date | 2026-11-17 |
| Tester (first name, or "MBA1 student", "non-MBA friend"; not in our team) | GSB student (a different one from the first test) |
| Run by | Wakaba |
| Device and browser | Mac (browser not recorded) |
| Finished the task? (yes / with help / no) | Yes |
| Time taken | 3 minutes |

## Path they took

1. Not recorded.

## Where they paused, clicked the wrong thing or backed up

- Not recorded.

## Exit interview

- **Anything else you'd change?**
  - Besides the riders' email addresses, wanted their contact details so they could WhatsApp them easily.
  - Wanted to say which terminal they're departing from, as a drop-down for each airport.

## What we learned

- Riders want a quick way to reach the whole group, not one email at a time.
- For airport rides, the terminal matters for planning the drop-off.

## What we changed (issue and PR links)

- Issue [#99](https://github.com/GSB-OS/gsb-os/issues/99): we didn't add phone numbers or WhatsApp, because GSB OS never stores phone numbers (CLAUDE.md, hard rule 1). Instead, the ride page has an **Email all riders** link that opens one email to everyone else in the ride, so riders can set up a WhatsApp group themselves if they want. PR [#87](https://github.com/GSB-OS/gsb-os/pull/87).
- Issue [#100](https://github.com/GSB-OS/gsb-os/issues/100): "Your flight" on airport rides now has a **Terminal** drop-down with each airport's terminals (SFO 1, 2, 3 and International; SJC A and B; OAK 1 and 2). Like the flight, only the rider and the person who posted the ride see it. PR [#87](https://github.com/GSB-OS/gsb-os/pull/87).
