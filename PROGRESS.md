# Progress report: Checkpoint 1 (Week 8)

GSB OS is one website for Stanford MBA students with a home dashboard and five
modules: Announcements, Academics, Events, Marketplace and Rideshare. Each of
the five team members owns one module. This file covers what we have built,
how it compares with our Week 8 goal, what is blocking us and what comes next.

> Written by Bruno from the work on GitHub as of November 11. Yerbatyr and
> Arjun will add their own updates in a follow-up pull request.

## Progress so far

**We set up the shared groundwork first.** The repo has a project brief, the
original team strategy and a `CLAUDE.md` that gives our coding agents the
team's rules: no grades or phone numbers stored, shared files need a human
first, and no pushes to `main`. We also built a design system in
`design-system/` with color and type tokens, component styles, the official
GSB and Stanford logos and a writing guide, so the five modules look and read
like one product.

**Academics has a working, clickable prototype on real data.** It is in three
open pull requests waiting for review (#8 data, #9 prototype, #16 syllabi), so
it is not on `main` yet.
- The prototype in `prototype/` lists all 296 MBA courses (core, Management
  Foundations and electives) with search and filters, and has a page for each
  course.
- Each course page shows official evaluation scores, how fast the course filled
  in last year's lottery, and twelve properties such as final exam, group
  project, cold calling, workload and AI-tool policy. Each property says
  whether it comes from the registrar, the syllabus or student comments.
- Claude summarized about 8,200 anonymous evaluation comments for 186 courses
  (themes, pros and cons, workload, tips) and extracted grading, policies and
  session schedules from 156 course syllabi.
- Placeholders are labeled on every page. Posting a review and the other four
  modules are placeholders until the shared app and login exist.

**Events and Rideshare have plans and tested logic.**
- Alejandro's Events plan is merged (#2). His calendar, validation and sign-up
  helpers with tests are on `feature/events-helpers`.
- Wakaba's Rideshare plan, trip logic and 46 tests are merged (#7).

**Foundation and Marketplace have not started on GitHub.** The shared Next.js
app, Neon databases, login and Vercel project (Yerbatyr) and the Marketplace
module (Arjun) have no commits yet. Issues #12 and #11 track them.

**What we learned.**
- Writing each module's plan first, with proposed tables and server rules,
  let us build and test logic before the app existed.
- Useful course data sits behind Stanford login in MyGSB and Carta. We collected
  it once with a script and commit only course-level aggregates and AI
  summaries, so the app never depends on those sites when it runs and the repo
  doesn't redistribute login-only data.
- Generating the AI summaries through Claude Code on a Claude subscription
  avoided keeping an API key anywhere in the project.

## Changes from our proposal

**We are behind on the shared foundation.** Our Week 8 goal was a deployed site
where all five of us can sign up and log in, with Academics and Marketplace
working on the live site. There is no deployed site and no login yet, so no
feature works end to end.

**Academics went further than planned on data.** The plan called for 10 to 30
hand-entered courses. The prototype has the full catalog, two years of
official evaluations, lottery history, AI comment summaries and syllabus
facts.

**Two scope questions are going to standup.** Academics has a proposal for a
course planner, which our plan lists as v2. Rideshare added airport trips, a
fare split and suggested rides, which go beyond the one-line scope in the
brief.

## Problems and questions

**The missing foundation blocks every module.** Without the Next.js app, login,
database and Vercel project, no one can merge pages or test on a preview
deployment. Teammates built plans and tested logic in the meantime.

**Two members have no technical work on GitHub yet.** We have opened issues
with clear first tasks (#11, #12) and will check progress at the Monday
standup.

**We need a team decision on one data rule.** `CLAUDE.md` says we never store
grades or bid results. The Academics data includes course-level evaluation
averages and the round in which each course filled last year. Neither is any
student's grade or bid, but we want the team to confirm the wording before
seeding them.

**Some data must stay behind Stanford login.** Evaluation scores, comments and
syllabi come from login-only Stanford systems. The prototype runs locally
until the shared login exists, and we will not deploy it publicly before then.

**Process gaps.**
- GitHub does not enforce required reviews on a free private repository, so
  review before merging depends on us. Several early PRs were merged without a
  review.
- We have no CI, no linter shared across modules and no gitleaks setup yet.
- Rideshare and Events are written in JavaScript and the Academics prototype in
  TypeScript. We need to pick one with the foundation.

**Where we need help.** We would like advice on where login-only course data
should live once the site has a Stanford login: kept on one owner's machine as
now, or in a private store such as Vercel Blob.

## Team contributions and next steps

| Person | Contributions so far | Week 9 priority | How we check it is done |
|---|---|---|---|
| **Yerbatyr** (foundation, home, announcements) | No commits yet | Next.js app on `main`, Neon databases, Stanford-only login, Vercel preview (#12) | All five of us sign up and log in on the preview URL |
| **Bruno** (academics) | Project brief, `CLAUDE.md`, design system, Academics data pipeline, prototype, comment and syllabus summaries (#8, #9, #16) | Move the catalog and course pages into the shared app, propose the reviews migration (#13) | Catalog and course page work on the preview deployment behind login |
| **Alejandro** (events) | Events plan (#2), calendar, validation and sign-up helpers with tests | Stub `/events` page in the shared layout, open the helpers PR (#14) | Page reachable on preview, tests pass |
| **Wakaba** (rideshare) | Rideshare plan, trip logic and 46 tests (#7) | Stub `/rideshare` page in the shared layout (#15) | Page reachable on preview, tests pass |
| **Arjun** (marketplace) | No commits yet | Create a listing and see it in the public grid (#11) | Works on preview with a photo in Vercel Blob |

**How we track it.** Each Week 9 priority is a GitHub issue with an owner, a
priority label and the check in the last column. Every change goes through a
pull request with one teammate's review.
