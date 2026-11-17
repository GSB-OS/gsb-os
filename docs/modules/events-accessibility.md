# Events: accessibility and usability pass

A pass over every Events page against **WCAG 2.2 AA** and **Nielsen's 10
usability heuristics**, as each test user (test.student@, test.leader@ and
test.admin@stanford.edu), at phone (375 px) and desktop (1280 px) widths, in
light and dark mode. Branch `feature/events-a11y`, November 2026.

## How it was checked

- **Pages:** the list (plain, filtered to empty, after "Event removed"), the
  event page (full with a waitlist, after "You're going", the leave
  confirmation, cancelled, imported, the admin remove confirmation), create,
  create with every required field empty, edit, the cancel confirmation,
  calendar month and week, My events, the Add to calendar menu, and a missing
  event.
- **axe-core 4.10** in headless Chromium, with the `wcag2a`, `wcag2aa`,
  `wcag21a`, `wcag21aa`, `wcag22aa` and `best-practice` rules, contrast
  included, on every page for every role, width and color scheme (192 page
  checks).
- **Keyboard:** tabbed through every page and checked that each stop shows a
  focus ring. The Add to calendar menu was checked to open with Enter and
  Space, move into its options with Tab, and close on Escape with focus back
  on its button.
- **Sizes:** every interactive element against WCAG 2.5.8 (24 px) and the
  design system's `tap-target` (44 px), and all text in `main` under 14 px.
- **Forms:** that each error is linked to its field (`aria-describedby`,
  `aria-invalid`) and where focus goes after a failed submit.
- **By eye:** phone screenshots of the list, the week view, an event page and
  the form with errors, against the heuristics.

## What was already right

- **No axe violations on any page, in either theme, at either width,
  contrast included.**
- Every field has a visible label. Help text and errors are linked with
  `aria-describedby`, invalid fields get `aria-invalid`, and the error text
  says how to fix it.
- Focus is visible on every stop as the design system's solid 2 px ring.
- No information by color alone. Categories, "Cancelled", "Going",
  "Waitlist #2" and "Today" are all text chips or labels. The current filter
  and tab use `aria-current` and a different shape (outline or underline),
  not only a color.
- Danger actions (leave, cancel, remove) are confirmed on the page first,
  and the confirm button repeats the action ("Leave event" / "Keep my
  spot").
- The month view becomes a list of days under 768 px, so nothing is squeezed
  into narrow columns. The table is hidden with `display: none`, so screen
  readers don't hear it twice.
- Each page has one clear primary action: "Create event" on the list, "Sign
  up" or "Join waitlist" on an event, "Create event" or "Save changes" on the
  form.

## What changed

| Finding | WCAG / heuristic | Fix |
|---|---|---|
| "Back to all events" and "Back to event" were 22 px tall | 2.5.8 Target size (min 24 px); design system 44 px | New `.app-backlink` wrapper gives the link the full `tap-target` height (the same pattern as `.app-subnav`). |
| After a failed submit, focus stayed on the button and the alert only said "Fix the fields marked below" | 3.3.1 Error identification, 2.4.3 Focus order; heuristic 9 (help users recover from errors) | The alert at the top of the form is now an error summary that lists each field with its error ("Title: Enter a title.") as a link that moves focus to the field. Focus moves to the summary after every failed submit. |
| The notice after an action ("You're going", "Changes saved", "Event removed") was on the page when it loaded, so screen readers often skipped it, and focus started at the top of the page | 4.1.3 Status messages; heuristic 1 (visibility of system status) | `FocusOnArrival` moves focus to the notice once, on load. |
| Sign up, Join waitlist, Leave, Cancel event and Remove event buttons gave no feedback while the request was running, and a second click sent it again | Heuristic 1 (visibility of system status), 5 (error prevention) | `SubmitButton` shows "Signing up…", "Leaving…", "Cancelling…", "Removing…" and ignores clicks until it finishes. Create and Save in the event form ignore a second click while saving. Both use `aria-disabled`, so the button keeps focus and is still read. |
| Seed events looked like real events | Heuristic 2 (match with the real world) | Seed events are saved as sample data: titles start with "Sample: " and descriptions with "Sample event for trying out GSB OS. It isn't real." Because it's in the data, the label shows on cards, the calendar, the event page, calendar exports and the home dashboard. Run `npm run db:seed` again to relabel an existing dev database. |

Files: `components/events/FocusOnArrival.tsx`, `components/events/SubmitButton.tsx`,
`components/events/EventForm.tsx`, `components/events/ui.tsx` (`Alert` takes
a list), `app/events/page.tsx`, `app/events/[id]/page.tsx`,
`app/events/[id]/edit/page.tsx`, `lib/events/seed.ts`, and the Events rules in
`app/globals.css`.

## Outside Events (not changed here)

These belong to the design system or the foundation. They're listed for the
group, not fixed in Events.

- **Tabs are 40 px tall.** `gso-tabs` links (Month / Week, All / Group events
  / Stanford calendars) are under the README's 44 px `tap-target`. They pass
  WCAG 2.5.8 (24 px). Fix in `design-system/components.css`.
- **Header brand link is 32 px tall.** The "GSB OS" link in
  `components/layout/SiteHeader.tsx` (`gso-brand`) is under 44 px.
- **12 px text.** `gso-chip` and the `.caption` type style are 12 px. WCAG has
  no minimum size, and it's readable at 200% zoom, but it's the smallest text
  in the app. Consider 13 to 14 px in `design-system/tokens.css` and
  `components.css`.
- **No error summary pattern in the design system.** `TextField.md` and
  `Alert.md` don't say where focus goes after a failed submit, or that the
  alert should list the fields. Events now does both. Worth adding to
  `Alert.md` so the other modules' forms match.
- **The sign-in form** (`components/auth/SignInForm.tsx`) has the same focus
  behavior Events had: after a failed sign-in, focus stays on the button.
- **"Sample data" as a real field.** Labeling seed events in the title works
  without a schema change. An `is_sample` column (a shared migration) would
  let every module show a "Sample" chip and filter samples out. Suggested for
  v2.

## Cost controls added on this branch

- **Creating events: 10 per user in any 24 hours** (`lib/events/limits.ts`),
  admins included. Counted from the `events` table, so no new table, and it
  holds across server instances. A per-user advisory lock means two submits at
  the same moment can't both take the last slot. Past the limit, the form
  says "You can create up to 10 events a day. Try again after Thu, Nov 12 ·
  6:00 pm."
- **Sign-up and leave: 30 requests per user in any hour** (#72, SA-33), both
  kinds together, logged in `event_actions` (migration 003). Leaving deletes
  the sign-up row, so it can't be counted from `event_signups`. Every request
  that gets past the check counts, and a refused one is neither applied nor
  logged. The event page says "You can sign up for or leave events up to 30
  times an hour. Try again after 6:00 pm." The daily cron deletes log rows
  older than a day.
- **Every list has a limit** (#58, SA-18; `PAGE_SIZES` in
  `lib/events/queries.ts`):
  - `/events`: 24 per page, with Previous page / Next page (`?page=`, 1 to
    100).
  - My events: 24 per section, each paged on its own.
  - Calendar: 300 events a month and 150 a week, with a note when the cap is
    reached.
  - Home dashboard query: 20.
- **Importer hard caps** (`lib/events/import/limits.js`):
  - 15 s per request.
  - 2 MB per response, checked by Content-Length and while reading.
  - 80 requests per site per run.
  - No request starts after 240 s, well inside Vercel's 300 s limit.
  - 300 events saved per source per run.
  - 30 Localist pages.
  - 5 GSB listing pages and 15 GSB event pages.
  - Redirects are followed only on the same host (never from https to http),
    at most 5, with robots.txt checked for each new URL (SA-34).

  A request cap fails that source for the run and leaves its events as they
  were. A cap on events or listing pages keeps the soonest events and never
  removes stored events it didn't check (`coveredUntil` in `store.ts`).

Tests: `tests/events/action-limits.test.js`, `tests/events/import-limits.test.js`,
plus the sample-data test in `tests/events/queries.test.js`.

## How to re-run the check

With `npm run dev` running and the seed loaded, sign in as each test user and
run axe-core (for example the axe DevTools extension) on the pages above at
375 px and 1280 px, in light and dark mode. Then tab through each page. The
audit for this pass used a Playwright script with axe-core loaded from outside
the repo, so it adds no dependency.
