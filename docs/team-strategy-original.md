> **Status: original planning document, partly superseded.** Converted from "Stanford MBA Ecosystem – Team Strategy" (.docx). Where it conflicts with [`project-brief.md`](project-brief.md) (the module list, who owns what, the phone-number rule, reviewer pairings), the brief wins. See the "Differences" section at the end of the brief. Still the reference for the tech rules, workflow, definition of done and risks.

# Vision and scope

One site, open to Stanford MBA students, that replaces the scattered Slack channels, Google Docs and group emails of the two-year journey. Version 1 ships five modules, each owned by one person, on one shared foundation. Anything not on the list below waits for v2.

| Module                   | Ships in v1                                                                                | Explicitly not in v1                              |
|--------------------------|--------------------------------------------------------------------------------------------|---------------------------------------------------|
| Home dashboard           | Today’s events, latest announcements, quick links                                          | Personalized feeds, notifications                 |
| Announcements and groups | Club pages, leaders post announcements, students follow groups                             | Comments, likes, direct messages                  |
| Academics                | Course catalog, student reviews and ratings, professor pages, bidding tips                 | Grades, GPA, anything from official transcripts   |
| Events and calendar      | Event listing, month/week calendar, sign-up with capacity, sports and social as categories | Payments, ticketing, Google Calendar two-way sync |
| Marketplace              | Buy/sell listings with photos, categories, contact via Stanford email                      | In-app payments, chat, shipping                   |
| Onboarding (MBA1)        | Document library, checklist, FAQ for incoming students                                     | Official enrollment or visa processing            |

Two hard rules carry over from the course. No sensitive data: no grades, no financial details, no home addresses, no phone numbers unless a student types one into their own listing. Access is limited to Stanford addresses, so the site is a community space, not a public one.

# Technical foundation

Use exactly the stack from A9 and A10 so nobody learns a new tool: Next.js on Vercel, Postgres on Neon, Claude Code as the builder, gitleaks hooks on every clone.

**Accounts and roles.** Login is required (unlike the miniproject) because group leaders must be the only ones who post announcements and students must own their listings. Keep it minimal: email and password, Stanford addresses only (`@stanford.edu` or `@gsb.stanford.edu`), password screening with zxcvbn plus Pwned Passwords as in A10, and sensitive fields encrypted at rest as in A10. Three roles: `student`, `group_leader`, `admin`. The admin role is assigned by hand in the database to the five of us; `group_leader` is granted by an admin from the admin page.

**Environments.** Three Neon projects (dev, preview, prod) and three sets of Vercel environment variables, same as A9. Every teammate has their own dev database so experiments never touch shared data. Only the Foundation owner deploys to production.

**Shared schema.** `lib/types.ts` and the migrations folder are shared by everyone. Changes to them are announced in the group chat before they’re made, and the Foundation owner reviews every migration. A seed script fills a fresh database with sample users, two clubs, ten courses, five events and three listings so each module can be built and demoed without waiting for the others.

**Data rules.**

- Store nothing from a transcript, bid results, or financial accounts.
- Marketplace contact is by Stanford email only; no phone fields.
- Images (listing photos, event banners) go to Vercel Blob or a similar store, never into the database.
- Deleting an account deletes the student’s listings, reviews and sign-ups.

# Roles: five equal workstreams

Each person owns one module end to end: database tables, pages, tests, and a demo. The Foundation role has less feature work because it carries the shared plumbing and the production deploys; the Events role is the heaviest feature, so it has no extra duties. Fill in names once you’ve agreed.

| \#  | Role                       | Owns (branch)         | Builds                                                                                                                                                                                             | Shared duty                                                                                   |
|-----|----------------------------|-----------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------|
| 1   | Foundation and Home        | `feature/foundation`  | Project setup, Neon and Vercel, login and roles, shared layout and design system, seed script, admin page (grant group-leader, remove content), home dashboard that pulls from the other modules   | Owns `lib/types.ts` and migrations; reviews every PR that touches them; deploys to production |
| 2   | Announcements and Groups   | `feature/groups`      | Group directory, group page, leaders create and edit announcements, students follow groups, announcement feed with filters                                                                         | Reviews Marketplace PRs                                                                       |
| 3   | Academics                  | `feature/academics`   | Course catalog with search and filters, course page with reviews and 1–5 ratings, professor pages, bidding tips section, one review per student per course                                         | Reviews Events PRs                                                                            |
| 4   | Events and Calendar        | `feature/events`      | Event creation (leaders and admins), listing with categories (academic, social, sports, career), month and week calendar views, sign-up with capacity and waitlist, “my events” page, ICS download | Reviews Academics PRs                                                                         |
| 5   | Marketplace and Onboarding | `feature/marketplace` | Listings with photos, categories and price, mark as sold, “contact seller” mailto link, my-listings page; plus the MBA1 onboarding hub: document library, checklist, FAQ                           | Reviews Groups PRs; runs the final end-to-end test                                            |

Why this split is balanced: roles 2, 3 and 5 are each about two tables and four pages; role 4 is three tables and five pages but has no review or infrastructure duty beyond its own; role 1 has the login system and the dashboard, which is roughly the same effort once auth is copied from A10.

A few dependencies to know up front:

- Everyone depends on role 1 for login, layout and the seed script. Role 1 ships those in the first week before anything else.
- Role 4 (events) reads groups from role 2, so an event can belong to a club. Agree on the `groups` table in week 1 and seed it.
- Role 1’s home dashboard reads from roles 2 and 4. It’s built last, in the final week, from whatever those modules expose.

# How we work

The miniproject workflow, with three additions: a protected `main`, named reviewers, and a weekly integration deploy.

**Branches.** `main` is always deployable and nobody pushes to it directly (turn on branch protection in GitHub: require a PR and one approval). Each person works on their own `feature/<module>` branch. Branch from `main`, never from a teammate’s branch; the miniproject showed how stacked branches make PRs hard to review. For a second piece of work, make a second branch (`feature/events-calendar-view`) rather than piling everything into one.

**Pull requests.** Open a PR as soon as something works, even if it’s small. Small PRs (one page, one table) get reviewed in minutes; a week’s work in one PR sits for days. Every PR needs: a one-paragraph description, a screenshot, tests passing, and one approval from the assigned reviewer in the roles table. The author merges after approval and deletes the branch.

**Daily rhythm.**

1.  `git checkout main` and `git pull` before starting.
2.  `git checkout feature/<module>` and `git merge main` to pick up teammates’ merged work.
3.  Build with Claude Code. Commit at least once a day. Push at the end of each session.
4.  If Claude Code wants to change `lib/types.ts` or a migration, stop and post in the chat first.

**Schema changes.** Post the proposed table or field in the chat with one line on why. The Foundation owner replies within a day. Once agreed, the requester makes the change in their own PR, and everyone pulls `main` the same day.

**Deploys.** The Foundation owner runs `vercel deploy` for a preview after each merge and `vercel deploy --prod` every Friday. The preview link is posted in the chat so everyone can click through each other’s work on a real server.

**Secrets.** Each teammate has their own dev Neon database in their own `.env.local`. Preview and production credentials and encryption keys are known only to the Foundation owner. Nobody pastes a connection string or key into the chat, a PR, or Claude Code. Gitleaks pre-commit and pre-push hooks are set up in the repo once, so every clone gets them.

**Communication.** One group chat, one pinned message with the roles table and the preview link. A 15-minute standup twice a week: what shipped, what’s blocked, any schema asks.

# Timeline

Four phases. Put real dates on them once the final deadline is confirmed; if you have less time, cut the “stretch” items first, never the integration week.

| Phase                        | Foundation (1)                                                                           | Groups (2)                                          | Academics (3)                                  | Events (4)                                            | Marketplace and Onboarding (5)                          | Gate to pass                                                       |
|------------------------------|------------------------------------------------------------------------------------------|-----------------------------------------------------|------------------------------------------------|-------------------------------------------------------|---------------------------------------------------------|--------------------------------------------------------------------|
| Week 1: Foundation           | Repo, Neon x3, Vercel, gitleaks, login and roles, layout, seed script, `lib/types.ts` v1 | Agree `groups` and `announcements` tables; wireflow | Agree `courses` and `reviews` tables; wireflow | Agree `events` and `signups` tables; wireflow         | Agree `listings` and `onboarding_docs` tables; wireflow | Everyone can log in on the preview site and sees the shared layout |
| Week 2: Build core           | Admin page (grant leader, remove content)                                                | Group directory, group page, post announcement      | Course catalog, course page, submit review     | Event list, create event, sign up                     | Listings grid, create listing, onboarding doc library   | Each module has one working page merged to `main`                  |
| Week 3: Complete modules     | Home dashboard (reads groups and events)                                                 | Follow groups, announcement feed, edit and delete   | Ratings summary, professor pages, bidding tips | Calendar views, capacity and waitlist, my events, ICS | Photos, mark sold, my listings, checklist and FAQ       | All v1 rows of the scope table are merged                          |
| Week 4: Integrate and polish | Final prod deploy, URL.md, backup of prod DB                                             | Fix review findings                                 | Fix review findings                            | Fix review findings                                   | End-to-end test of the whole flow; bug list             | Demo walkthrough works on production without a workaround          |

Stretch items, only if a module finishes early: notifications on new announcements for followed groups, Google Calendar export for events, saved searches in Academics, “interested” count on listings.

Milestones to put in everyone’s calendar:

- [ ] End of week 1: preview site live with login, all five can sign in
- [ ] End of week 2: five PRs merged, one per module
- [ ] End of week 3: feature freeze; no new tables after this
- [ ] Mid week 4: full end-to-end test on preview
- [ ] Two days before deadline: production deploy, URL.md committed, everyone clicks through prod

# Definition of done and demo checklist

A module is done when its owner can run this script on the production site with a fresh test account and nothing breaks. Use the same script for the final presentation.

1.  Sign up with a Stanford address and a strong password; a weak or leaked password is rejected with a clear message.
2.  Land on the home dashboard: today’s events and the three latest announcements appear.
3.  Open a club page, follow it, and (as a leader account) post an announcement; it appears in the feed.
4.  Search the course catalog, open a course, leave a rating and review; the average updates.
5.  Open the calendar, find an event, sign up; it appears under “my events” and the capacity count drops by one.
6.  Create a marketplace listing with a photo; mark it sold; it disappears from the public grid.
7.  Open the MBA1 onboarding hub, download a document, tick a checklist item.
8.  As admin, remove a listing and grant a student the group-leader role.
9.  Open any page on a phone; nothing overflows.
10. Check the Neon `users` table: no plaintext in encrypted fields.

Per-module checklist before opening the final PR:

- [ ] Tests for the module’s server logic pass (`npm test`)
- [ ] Empty states handled (no events yet, no reviews yet, no listings yet)
- [ ] Errors show a friendly message, not a stack trace
- [ ] No `lib/types.ts` changes without a chat thread
- [ ] Screenshot in the PR description

# Risks and how we handle them

| Risk                                                                 | Likelihood     | What we do                                                                                                                                                                       |
|----------------------------------------------------------------------|----------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Scope creep: six modules become twelve                               | High           | The scope table is the contract. New ideas go to a “v2” list in the chat, not into a branch.                                                                                     |
| Login takes longer than expected and blocks everyone                 | Medium         | Foundation copies the A10 auth code on day one. If it isn’t working by day 3, the other four build against the seed users and a temporary “pick a user” dropdown until it lands. |
| Two people change `lib/types.ts` at once and conflict                | Medium         | Announce before changing; Foundation reviews; small PRs merged the same day.                                                                                                     |
| Stacked branches make PRs unreviewable                               | Medium         | Always branch from `main`. If someone needs another person’s unmerged work, that work gets merged first, even if small.                                                          |
| A teammate goes quiet for a week                                     | Medium         | Modules are independent, so the site still demos. The reviewer paired with that module picks up the minimum (one working page) in week 4.                                        |
| Secrets leak into GitHub                                             | Low with hooks | Gitleaks hooks in the repo; separate dev databases; only Foundation holds prod keys. If a leak happens, rotate the key in Neon and Vercel the same hour.                         |
| Production database gets wiped by a bad migration                    | Low            | Migrations run on preview first. Foundation exports a backup from Neon before any production migration in week 4.                                                                |
| Sensitive data creeps in (someone adds a phone field or grade field) | Low            | Reviewers reject it. The data rules in the Technical foundation section are part of PR review.                                                                                   |

Open questions to settle at the first meeting:

- [ ] Final deadline and presentation date
- [ ] Who takes which role (fill the names into the roles table)
- [ ] App name and domain (a `vercel.app` subdomain is fine for the class)
- [ ] Whether `@gsb.stanford.edu` addresses exist for your cohort, or only `@stanford.edu`
