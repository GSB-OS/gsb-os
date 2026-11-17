# Usability review against Nielsen Norman's 10 heuristics

Done for Checkpoint 2 on the `main` branch as of November 17, 2026, including the move of Academics data to Postgres. Each feature's main task was walked in a browser, signed in as the seeded student, group leader and admin, at desktop width and at 375px, in light and dark mode. The accessibility results are in [`contrast.md`](contrast.md) and in the axe specs in `tests/e2e/` (`npm run test:e2e`).

The heuristics are numbered as Nielsen Norman Group lists them:

| # | Heuristic |
|---|---|
| H1 | Visibility of system status |
| H2 | Match between the system and the real world |
| H3 | User control and freedom |
| H4 | Consistency and standards |
| H5 | Error prevention |
| H6 | Recognition rather than recall |
| H7 | Flexibility and efficiency of use |
| H8 | Aesthetic and minimalist design |
| H9 | Help users recognize, diagnose and recover from errors |
| H10 | Help and documentation |

"Fixed" means the change is in this branch. Everything else is listed for its owner at the end.

## Find a course (Academics, Bruno)

The task was to search the catalog for "negotiation", open a course and come back to the list.

What holds

- The "6 of 296 courses" line updates as you type and is read out by screen readers (H1).
- Course codes, quarters (Autumn 2026), "core" and "elective" match the words students use (H2).
- Filters are visible toggle buttons with a pressed state, so nobody has to remember codes or syntax (H6). Search matches code, title or professor (H7).
- Each course page leads with what students ask first: the overall score, workload, final exam, group project and cold calling, each with its source (H8, H10).
- The empty search now says `No courses match "zzzz"`, tells you to check the spelling or search by code, and offers Clear filters (H9, fixed).

What breaks

- The search and filters live only in the page's memory. Going to a course and pressing Back clears them, so you search again (H3, H6). Keeping them in the URL (`?q=negotiation&quarter=Winter`), as Events and Marketplace do with their filters, would fix both and make a search shareable. Tabs.md also asks for the selected view in the URL.
- Each course card is one big link, so a screen reader reads the code, title, rating, chips, bars and comment count as the link name (H8). Naming the link by the course title, with the rest as its description, would make the list faster to scan by ear.
- The category tabs didn't respond to the arrow keys, which the tabs pattern promises (H4). Fixed.
- The course page's reviews section said reviews would open "once login is live", which stopped being true (H2). Fixed, it now says reviews aren't built yet and points to the official scores.
- A missing course (`/academics/courses/not-a-course`) shows Next.js's bare "404 This page could not be found" with no link back. Events and Marketplace have their own not-found pages (H9). Academics has an `error.tsx` and a page for when the course data isn't loaded, which covers the other failure.

## Plan a quarter (Academics planner, Bruno)

The task was to add STRAMGT 353 from its course page, open the planner, add a course by code, mistype a code, and start over.

What holds

- Add to plan confirms with "Added to Autumn Y2" and a link to the planner, and the planner says which courses it pulled in when it opens (H1).
- Each quarter shows its units against the 8 to 20 unit limits as a bar with the number in text, and graduation progress lists every rule with "Met" or what's missing (H1, H6).
- Problems are flagged on the course that causes them, with a word ("Problem", "Check", "Note") and an icon as well as color (H9).
- A mistyped code gets "We couldn't find NOPE 999. Pick a course from the list, or check the code on ExploreCourses." under the field (H9).
- The course box offers every catalog course as you type (H6, H7). Export and import to CSV covers moving between browsers (H7).
- "Saved in this browser only. The plan holds courses and units, never grades." says what happens to the data (H10).

What breaks

- Start over used the browser's confirm dialog, which the writing guide rules out and which looks like nothing else in GSB OS (H4, H5). Fixed, it now asks on the page with Start over and Keep my plan, and focus returns to the button.
- After Add to plan, the button disappeared and keyboard focus fell to the top of the page (H3). Fixed, focus moves to the confirmation.
- The week view's quarter tabs didn't respond to the arrow keys (H4). Fixed.
- Planner warnings were 13px and the week view 11px, below the design system's sizes (H8). Fixed, 14px and 12px.
- Each quarter's add field has a placeholder and a hidden label. The visible hint disappears once you start typing (H6). A short visible label ("Add a course") would help.
- The plan is stored only in the browser, so it's lost on another device unless you export it. The page says so, which is the right call until the planner has an account-backed save (H1, H10).

## Sign up for an event (Events, Alejandro)

The task was to open an event with room, sign up, check My events, and start to leave.

What holds

- The sign-up panel shows "1 / 12 going · 11 spots left" before, and "You're going. It's on your My events page." after (H1).
- Leaving asks on the page, names the event and the consequence ("You can sign up again while there's room."), and the buttons say exactly what they do: Leave event and Keep my spot (H3, H5).
- A full event says so and offers Join waitlist, and a waitlisted student sees their place in line (H1, H9).
- Filters for category and source live in the URL, so Back, reload and sharing keep them (H3, H7).
- The event form puts one summary alert at the top and an error under each field ("Enter a start date and time.") (H9).
- Add to calendar covers Google, Outlook and a .ics file, and it closes on Escape with focus back on its button (H7).

What breaks

- Nothing serious was found. The seeded student is already going to two seeded events, so the first visit to /events shows "Going" on most cards. That comes from the seed data.

## Create a listing (Marketplace, Arjun)

The task was to create a listing with an empty form first, then with a title, category and price, then open the delete confirmation.

What holds

- Submitting the empty form keeps what you typed and shows "Enter a title." and "Choose a category." under the fields (H9).
- Help text answers the obvious questions before they come up: "Price in dollars. Leave empty if it's free." and "Don't include your phone number" (H5, H10).
- After creating, the listing page says "Listing created. It's in the Marketplace grid now." (H1).
- Delete asks on the page and says it can't be undone (H5).
- Category filters are links that set `?category=`, so Back and sharing work (H3).

What breaks

- The delete confirmation's second button is "Cancel", and so is the edit form's. Events uses "Keep my spot" and "Keep event", the planner now uses "Keep my plan", and the writing guide asks for "Delete listing" / "Keep listing" (H4).
- The grid shows two primary buttons at once, the selected category filter and Create listing. The README allows one primary per view (H4, H8). Events marks the selected filter with the secondary style.
- Empty-state titles end with a period ("No active listings.", "Nothing sold yet.") where every other module's titles don't, and the writing guide says titles take no period (H4).
- The page shows "Preview of Marketplace" while listings are kept in memory. That's honest and should go when the listings table lands (H1).

## View rides (Rideshare, Wakaba)

The task couldn't be walked. `/rideshare` on `main` is still the "Coming soon" placeholder, so there are no rides to view. The placeholder itself passes axe in both themes and at 375px. Its only button goes to Browse events, which reads oddly on a rides page (H2). The Rideshare plan in `docs/modules/rideshare.md` already uses the guide's words (ride, seats, Post a ride, Join ride), which will keep it consistent with the rest.

## Shared shell (Yerbatyr)

What holds

- Sign-in errors are specific and calm: "That email and password don't match. Try again." (H9).
- The header marks the current section and works on phones through the Menu button. Both header menus close on Escape and return focus (H3, H4).
- Every focusable control on the pages tested shows the 2px focus ring in both themes.

What breaks

- There was no way to skip past the header with the keyboard (WCAG 2.4.1, H7). Fixed, a "Skip to main content" link now comes first on every page.
- The account menu button was named only by the student's name, so a screen reader announced "Sam R., button" with no hint it opens a menu (H6). Fixed, it now reads "Sam R., account menu".
- There's no app-wide `not-found.tsx` or `error.tsx`. An unknown address shows Next.js's unstyled "404 This page could not be found." (H9).
- The phone menu button keeps the name "Open menu" while the menu is open. SiteHeader.md specifies that label, so changing it to "Menu" is a design-system change for the group.
- Home and Announcements are still placeholders.

## Inconsistencies between modules

| Pattern | Academics | Events | Marketplace | Proposal |
|---|---|---|---|---|
| Page header above the title | Course page has a "Course catalog / STRAMGT 353" line plus an eyebrow. Planner's eyebrow is an "ACADEMICS" link typed in capitals. | `PageHeader` with an optional eyebrow, "Back to all events" at the bottom of an event | Eyebrow links "Marketplace · My listings" in sentence case, without the uppercase eyebrow style | Agree on one way back: an eyebrow link to the parent page, styled with `eyebrow`. A shared `PageHeader` component in `components/layout/` would settle it. |
| Category filters | Toggle buttons and `gso-tabs` in page memory | Link buttons in the URL, selected one secondary, others ghost | Small link buttons in the URL, selected one primary, others secondary | Use the Events pattern everywhere. Keep filters in the URL. |
| Empty states | Catalog had no icon and a `p` title (fixed). Reviews placeholder had no icon. | Icon, heading, sentence, button | Icon, heading, sentence, button. Titles end with a period. | Icon, heading without a period, one sentence, one button, per EmptyState.md |
| Confirming a destructive action | Browser dialog in the planner (fixed, now on the page) | On the page, "Leave event" / "Keep my spot", "Remove event" / "Keep event" | On the page, "Delete listing" / "Cancel" | On the page, with "Keep ..." as the second button, per the writing guide |
| Secondary button on a form | Not applicable | "Back to events", "Back to event" | "Cancel" | Pick one. "Back to ..." names where it goes. |
| Success messages | Inline status next to the control | `?notice=` alert at the top | `?done=` alert next to the content | Both URL approaches work. Alerts should use the same title-then-body shape, which they already do. |
| Busy submit buttons | Not applicable | `aria-disabled` while saving | `disabled` while saving | `aria-disabled` keeps the button focusable and announced, as the auth forms do |
| Not-found and error pages | `error.tsx` only | `not-found.tsx` and `error.tsx` | `not-found.tsx` and `error.tsx` | Add `not-found.tsx` for Academics, and an app-wide pair in the shared shell |
| Primary buttons per view | One | One | Two on the grid | One, per the README |

## Fixed in this pass

| Fix | Where | Heuristic or WCAG |
|---|---|---|
| Skip to main content link | Shared layout | WCAG 2.4.1, H7 |
| Account menu button says it's the account menu | Shared header | H6 |
| Scrollable course tables take keyboard focus | Academics course page | WCAG 2.1.1 (axe serious) |
| Arrow keys, Home and End in the catalog and week view tabs | Academics | H4, WCAG 2.1.1 |
| Focus moves to the Add to plan confirmation | Academics course page | H3, WCAG 2.4.3 |
| Start over asks on the page | Academics planner | H4, H5 |
| Search names itself in the empty state, with an icon | Academics catalog | H9 |
| Hidden "Courses" heading above the course cards | Academics catalog | Heading order |
| Planner warnings 14px, week view 12px | Academics planner | Readability |
| Reviews placeholder copy | Academics course page | H2 |

## Still open, by owner

| Item | Module | Owner | Heuristic |
|---|---|---|---|
| Keep catalog search and filters in the URL | Academics | Bruno | H3, H6 |
| Name course card links by title | Academics | Bruno | H8 |
| Visible label on the planner's add-course field | Academics | Bruno | H6 |
| `not-found.tsx` for course pages | Academics | Bruno | H9 |
| "Keep listing" on the delete confirmation, and one name for the edit form's second button | Marketplace | Arjun | H4 |
| One primary button on the grid (selected filter as secondary) | Marketplace | Arjun | H4, H8 |
| No period on empty-state titles | Marketplace | Arjun | H4 |
| `aria-disabled` on busy submit buttons | Marketplace | Arjun | H4 |
| App-wide `not-found.tsx` and `error.tsx` | Shared shell | Yerbatyr | H9 |
| A shared `PageHeader` with one way back to the parent page | Shared shell | Yerbatyr | H4 |
| Phone menu label (SiteHeader.md change) | Design system | Group | H4 |
| Arrow-key behavior in Tabs.md, so every module builds tabs the same way | Design system | Group | H4 |
| `rating-empty` contrast (see contrast.md) | Design system | Group | WCAG 1.4.11 |
| Rideshare's main task, once the module lands | Rideshare | Wakaba | All |
