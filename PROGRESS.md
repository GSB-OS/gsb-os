# Progress report: Checkpoint 1 (Week 8)

GSB OS is one website for Stanford MBA students with a home dashboard and five
modules: Announcements, Academics, Events, Marketplace and Rideshare. Each of
the five team members owns one module. This file covers what we have built,
how it compares with our Week 8 goal, what is blocking us and what comes next.

> **Draft for the team.** Items marked _[to confirm]_ need the owner's own
> words before we submit.

## Progress so far

**We set up the shared groundwork first.** The repo has a project brief, the
original team strategy and a `CLAUDE.md` that gives our coding agents the
team's rules (no grades or phone numbers stored, shared files need a human
first, never push to `main`). We also built a design system in `design-system/`
with color and type tokens, component styles, the official GSB and Stanford
logos and a writing guide, so the five modules look and read like one product.

**Academics has a working prototype on real data** (PRs #8 and #9, open for
review).
- A clickable Next.js prototype in `prototype/` lists all 296 MBA courses
  (core, Management Foundations and electives) with search, filters and a
  page for each course.
- Each course page shows official evaluation scores, properties such as final
  exam, group project, cold calling and participation weight, how fast the
  course filled in last year's lottery, and an AI summary of student comments.
- The data comes from the public ExploreCourses API and from MyGSB and Carta,
  which need a Stanford login. The AI summaries are generated with Claude from
  about 8,200 anonymous evaluation comments.

**Events and Rideshare have plans and tested logic.**
- Alejandro's Events plan is merged (PR #2). His calendar, validation and
  sign-up helpers with tests are on `feature/events-helpers`.
- Wakaba's Rideshare plan, trip logic and 46 tests are merged (PR #7).

**Foundation and Marketplace.** _[to confirm: Yerbatyr on the Next.js app,
Neon databases, Vercel and login, and Arjun on Marketplace.]_ None of this work is
on GitHub yet.

**What we learned.**
- Writing each module's plan first, with proposed tables and server rules,
  made it easy to build and test logic before the app existed.
- Several useful sources (MyGSB, Carta) sit behind Stanford login and change
  their structure often. We now pull them once with a script and keep the
  results in the repo, so the app never depends on them at runtime.

## Changes from our proposal

**We are behind on the shared foundation.** Our Week 8 goal was a deployed site
where all five of us can sign up and log in, with two features working on the
live site. There is no deployed site and no login yet, so no feature works
end to end.

**Academics went further than planned on data.** The plan called for 10 to 30
hand-entered courses. The prototype has the full catalog, two years of
official evaluations, lottery history and AI comment summaries. Posting a
review, the part that needs login and a database, is still a placeholder.

**Two scope questions are going to standup.** Academics has a proposal for a
course planner, which our plan lists as v2. Rideshare added airport trips, a
fare split and suggested rides, which go beyond the one-line scope in the
brief.

## Problems and questions

**The missing foundation blocks every module.** Without the Next.js app, login,
database and Vercel project, no one can merge pages or test on a preview
deployment. Teammates built plans and pure logic in the meantime.
_[to confirm: Yerbatyr's status and what he needs.]_

**We need a team decision on one data rule.** `CLAUDE.md` says we never store
grades or bid results. The Academics data includes course-level evaluation
averages and the round in which each course filled last year. Neither is any
student's grade or bid, but we want the team to confirm the wording before
seeding them.

**Some data must stay behind Stanford login.** Evaluation scores and comments
come from login-only Stanford systems. The prototype runs locally until the
shared login exists, and we will not deploy it publicly before then.

**Process gaps.**
- GitHub does not enforce required reviews on a free private repository, so
  review before merging depends on us. A few early PRs were merged without a
  review.
- We have no CI, no linter shared across modules and no GitHub issues yet, and
  gitleaks is not installed on every machine.

**Where we need help.** We would like advice on keeping large data files
(about 15 MB of course data) in the repo versus moving them to Vercel Blob.

## Team contributions and next steps

| Person | Contributions so far | Week 9 priority (proposed) | How we check it is done |
|---|---|---|---|
| **Yerbatyr** (foundation, home, announcements) | _[to confirm]_ | Next.js app on `main`, Neon dev and preview databases, Stanford-only login, Vercel preview | All five of us sign up and log in on the preview URL |
| **Bruno** (academics) | Project brief, `CLAUDE.md`, design system, Academics data pipeline and prototype (PRs #8, #9) | Move the catalog and course pages into the shared app, propose the reviews migration | Catalog and course page work on the preview deployment behind login |
| **Alejandro** (events) | Events plan (PR #2), calendar, validation and sign-up helpers with tests | Stub `/events` page in the shared layout, open the helpers PR | Page reachable on preview, tests pass |
| **Wakaba** (rideshare) | Rideshare plan, trip logic and 46 tests (PR #7, merged) | Stub `/rideshare` page in the shared layout | Page reachable on preview, tests pass |
| **Arjun** (marketplace) | _[to confirm]_ | Create a listing and see it in the public grid | Works on preview with a photo in Vercel Blob |

**How we will track it.** Starting Week 9, each priority above becomes a GitHub
issue with an owner, a priority label and the check in the last column. Every
change goes through a pull request with one teammate's review.
