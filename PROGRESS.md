# Progress report

GSB OS is one website for Stanford MBA students with a home dashboard and five
modules: Announcements, Academics, Events, Marketplace and Rideshare. Each of
the five team members owns one module. The newest checkpoint comes first.

## Checkpoint 2 (Week 9)

> Based on the work on GitHub as of November 17.

### Progress since Checkpoint 1

**The site is live at https://gsb-os-one.vercel.app.** Students sign up and
sign in with a Stanford email. Each deploy applies the database migrations
before it builds.

**All five modules, Announcements and the home dashboard are on `main`.**
- Foundation (Yerbatyr): login with screened passwords, three roles and the
  shared layout (#31). Names and emails are encrypted with a key per student
  (#73). Students can delete their account and everything they posted (#90).
  Sign-in and sign-up have attempt limits, the seed script refuses to run
  against production, and sessions end after 7 days unused (#89).
- Announcements and the home dashboard (Yerbatyr, #92).
- Academics (Bruno): the catalog, course pages, the course planner, GSBGEN 390,
  across-the-street courses, the academic calendar and professor pages, all
  behind sign-in and read from Postgres (#39, #93). Course pages say how the AI
  summaries are made (#93). Evals check the AI summaries (#19), and a runbook
  explains how to refresh the data each term (#20).
- Events (Alejandro): event pages, create, edit and cancel, sign-ups with a
  waitlist, month and week calendars, My events, Add to calendar and a daily
  import of Stanford events (#27 to #30, #36), with an accessibility pass and
  cost controls (#76). Group leaders post only for the groups they lead (#91).
- Marketplace (Arjun): the listing grid, create, edit, mark as sold, delete and
  My listings (#32 to #37, #65), stored in Postgres (#75).
- Rideshare (Wakaba): browse and filter rides, post a ride, join or leave, My
  rides and Email all riders. Ride details and flights are encrypted, and a
  rider's flight is shown only to them and the organizer (#87).

**Security, accessibility and the Checkpoint 2 docs.**
- An AI security audit is in `SECURITY-AUDIT.md` (#40, #66). Each finding is a
  GitHub issue labeled `security`. 27 are closed and 10 are open. Eight came
  from the Rideshare review, and all but one of those are closed.
- Fixes on `main` include security headers and a content security policy,
  secret scanning and `npm audit` on every pull request (#78), account
  deletion, encryption, event limits and the Academics audit fixes.
- The hand-written docs are `SECRETS.md`, `ENCRYPTION.md`, `COST-CONTROLS.md`,
  `AI-EVALS.md`, `AI-SAFETY.md` and `AI-CONSENT.md` (#64).
- End-to-end tests check every page against WCAG 2.2 AA with axe, and we did a
  contrast check and a usability review (#94).

### Changes from our plan

- **Academics moved fully into the shared app.** The `prototype/` app stays for
  reference, runs only on the owner's machine and refuses to start in
  production.
- **The course planner is on `main`** (#17). Our plan listed it as v2.
- **Encryption goes further than A10.** Each student has their own data key,
  wrapped by a master key, instead of one key for every field.
- **Marketplace photos are kept in memory** until the Vercel Blob store is set
  up.
- **Course reviews and bidding tips are on course pages**, shown without the
  author's name, with admins able to remove any of them.

### Problems and questions

- **Sign-up now checks that the student owns the email (#42, #50).** It
  emails a single-use link through Resend, and the account can't sign in until
  the link is opened. Production needs a Resend API key and sender address in
  Vercel before this deploys. Stanford single sign-on stays a v2 idea.
- **Vercel deploys only the project owner's commits.** Every other pull
  request, and the latest `main` commit (#91), shows "Deployment was blocked".
  Vercel's free plan doesn't deploy commits from other people on a private
  repository. Production runs the version just before #91, and no one but
  Yerbatyr can check their work on a preview, which our definition of done
  requires. Our next step is for the team to choose between a paid Vercel
  team and a deploy step in GitHub Actions.
- **Rideshare has its own encryption key.** `RIDESHARE_ENCRYPTION_KEY` must be
  set in Vercel before Rideshare can save rides there. It's a second master
  key next to the shared one from #73, with its own rotation steps. Moving
  Rideshare onto the shared key would leave one key to manage.
- **The AI work needs a person's check.** The golden-set labels were made by AI
  and need a manual review, and the prompt changes haven't been re-evaluated.
  We also need to confirm that model training is off on the subscription the
  pipeline uses (#62) and keep source text apart from instructions in the
  prompts (#61).
- **CI runs secret scanning and `npm audit`, but not the tests or the build.**

### Team contributions and next steps

| Person | Since Checkpoint 1 | Next |
|---|---|---|
| **Yerbatyr** (foundation, home, announcements) | Login, roles and shared layout, per-student encryption, account deletion, Announcements and the home dashboard (#31, #73, #90, #92) | Merge the email ownership check (#42, #50) once `RESEND_API_KEY` and `MAIL_FROM` are in Vercel, `RIDESHARE_ENCRYPTION_KEY` and the Vercel Blob store in Vercel, redeploy `main` |
| **Bruno** (academics) | Academics in the shared app with evals, runbook and tables, security audit, headers and CSP, accessibility tests, Checkpoint 2 docs, sign-in limits and sessions (#16 to #26, #39, #40, #64, #78, #89, #93, #94) | The prompt fix (#61), and the tuning run's before-and-after results |
| **Alejandro** (events) | All of Events, the import, the security audit review, leaders posting only for their groups (#27 to #30, #36, #66, #76) | Limits on sign-up and leave (#72) |
| **Wakaba** (rideshare) | All of Rideshare with encrypted ride data, and fixes for 8 of the 9 Rideshare security findings (#7, #87) | Bind ciphertexts to their ride (#85), and decide with Yerbatyr whether Rideshare moves onto the shared key |
| **Arjun** (marketplace) | All of Marketplace, stored in Postgres (#32 to #37, #65, #75) | Photos in Vercel Blob and the Marketplace security issues (#68 to #71) |

Each item is a GitHub issue or pull request with an owner. A pull request
counts as done once it's merged and works on the live site.

## Checkpoint 1 (Week 8)

> Written by Bruno from the work on GitHub as of November 11. Yerbatyr and
> Arjun will add their own updates in a follow-up pull request.

### Progress so far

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

### Changes from our proposal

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

### Problems and questions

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

### Team contributions and next steps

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
