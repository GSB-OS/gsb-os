# Academics: course planner

**Status:** working in the prototype at `/academics/planner`. The module plan
([`academics.md`](academics.md)) first listed a schedule builder under *Not in
v1*. The module owner asked for it in November 2026, so confirm the scope change
at the next standup (`CLAUDE.md` rule 6).

Reference design: the student-made spreadsheet
[`../sources/mba-course-planner-template.xlsx`](../sources/mba-course-planner-template.xlsx)
(tabs Dashboard, Courses, Requirements, Standing, Grading). The planner exports
and imports the same columns as its Courses tab.

## What the student does

1. Pick their class (Class of 2027 or 2028). The planner starts with the
   first-year core at base level: the fixed 16 Autumn units plus Data &
   Decisions and Managerial Economics in Winter.
2. Add courses to seven quarters (six plus an optional Summer): any GSB course,
   any across-the-street course GSB students took in 2024-25, and GSBGEN 390.
   From a course page, "Add to plan" sends the course to the planner.
3. Choose units for variable-unit courses, letter or pass/fail where the course
   allows both, and a section where there's more than one.
4. See graduation progress, each quarter's load, problems per course, and a week
   view of each quarter with time conflicts in red.
5. Export to CSV (the template's columns) or import a CSV from the template.

## Rules the planner checks

From MyGSB's academic policies for students entering 2026-27 (read 21 September
2026 and captured in the template) and the survival guide, ch. 13. The values
live in `RULES` in [`prototype/lib/academics/planner.ts`](../../prototype/lib/academics/planner.ts).
**Re-check them on MyGSB each year** and update that one object.

| Rule | Value | How the planner applies it |
|---|---|---|
| Total units | 90 | Sum of the units that count (see the next row) |
| What doesn't count | | GSB courses in Summer, core courses taken after the first year, across-the-street courses numbered under 100, independent study past 4 units |
| GSB units for a letter grade | at least 70 | GSB courses planned for a letter grade |
| Units at the GSB | at least 80 of the 90 | So at most 10 across-the-street units count |
| Units for a letter grade | at least 80 of the 90 | So at most 10 pass/fail units count |
| Quarters enrolled | 6, Summer excluded | Quarters with at least one course |
| Core | 9 courses in the first year | Managing Groups & Teams, Organizational Behavior, Leadership Laboratory, Leading with Values, Financial Accounting, Finance, Optimization & Simulation Modeling, Data & Decisions, Managerial Economics, at any level |
| Management Foundations | 15 units from 3 of 5 categories, first year, letter grade | Categories Foundations+, Marketing, Operations, Strategy, Strategy Beyond Markets. Human resources, information management and macroeconomics courses count as Foundations+ |
| Quarter load | at least 8, at most 20 | Under 8 needs the MBA Program's permission. Over 20 is an error. Under 12 is flagged light |
| First quarter | exactly the 16-unit core | Electives in Autumn of the first year are flagged |
| Lottery | stops at 15 units | Units above 15 get a note to add them at open enrollment |
| Independent study | at most 4 units count | GSBGEN 390 and GSBGEN 393, any number of quarters, pass/fail only |
| Grading basis | per course | Pass/fail not allowed, mandatory or optional, from ExploreCourses |
| Offered that quarter | 2026-27 schedule | Flagged when the quarter falls in 2026-27 and the course has no section that quarter. Other years get a note to check again |
| Time conflicts | days, times and dates | Half-quarter courses that share a slot in different halves don't clash |
| Global Experience Requirement | done before Winter of the second year | Status the student sets |

## What it deliberately leaves out

- **Grades, GPA and academic standing.** The template computes them, but
  `CLAUDE.md` rule 1 forbids storing grades. The planner has no grade fields.
- **Bids and lottery results.** It only notes the 15-unit lottery cap.
- **Enrollment.** It doesn't register anyone for anything.

## Where the data comes from

`scripts/academics/build_planner_data.py` writes
`prototype/data/academics/planner.json` (about 190 KB) from `courses.csv`,
`sections.csv`, `ats-courses-2024-25.csv`, `ats-carta.csv` and the app's
`courses.json`. `npm run data` runs it after `build_app_data.py`.

## Storage

The plan is kept in the browser (`localStorage`) for now. In the shared app
each student's plan has its own keys, built from their user id by
`planStorageKeys()` in `lib/academics/planner.ts`. On a shared computer the
next student who signs in starts from their own plan and never sees the
previous student's, even if that student didn't sign out (SA-37). The planner
deletes the old keys that weren't tied to a student, since their owner is
unknown. Plans could later move to the database with these tables (a shared
migration, so announce it first):

```sql
plans (
  id          primary key,
  user_id     references users on delete cascade,  -- account deletion removes plans
  start_year  smallint not null,
  ger_status  text not null default 'not_yet',
  updated_at  timestamptz default now()
)

plan_items (
  id          primary key,
  plan_id     references plans on delete cascade,
  quarter     text not null,          -- 'A1' ... 'S2', 'U1' for Summer
  course_code text not null,          -- 'STRAMGT 353' or across the street 'CS 106A'
  section     text,
  units       smallint not null check (units between 0 and 20),
  basis       text not null check (basis in ('letter', 'pf'))
)
```

Plans are private to their owner. No grade, score or bid columns.

## Tests

`prototype/tests/academics/planner.test.ts` checks every rule above against the
real planner data: the starter plan, unit limits, what counts, the independent
study cap, pass/fail and across-the-street budgets, Management Foundations,
conflicts (including half-quarter courses), offered quarters, a full plan that
meets every rule, the CSV round trip and stored-plan validation.
