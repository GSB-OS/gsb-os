# Academics: course planner (proposal)

**Status:** requested by the module owner. The module plan
([`academics.md`](academics.md)) lists "schedule builder" under *Not in v1*,
and `CLAUDE.md` rule 6 says out-of-scope ideas go on the v2 list, so moving
this into v1 needs to be raised at a standup first. This doc is the spec
either way.

Reference design: the student-made spreadsheet
[`../sources/mba-course-planner-template.xlsx`](../sources/mba-course-planner-template.xlsx)
(blank template; tabs Dashboard, Courses, Requirements, Standing, Grading).
MyGSB's own Course Research Tool also has a per-quarter "Course Planner"
panel with a weekly visualizer; ours should feel familiar next to it.

## What the student does

1. Lay out a two-year plan: six quarters (Autumn Y1 … Spring Y2), adding
   courses from the catalog (GSB, across-the-street, GSBGEN 390).
2. See per quarter: total units, a weekly calendar of the chosen sections,
   and time conflicts.
3. See progress toward graduation: units, core checklist, Management
   Foundations coverage, other requirements.

## Rules the planner checks

From MyGSB's academic policies for students entering 2026–27 (as captured in
the template; re-check each year):

| Rule | Value |
|---|---|
| Total units | 90 |
| GSB units for a letter grade | ≥ 70 |
| Units taken at the GSB (of those that count) | ≥ 80 |
| Units for a letter grade (of those that count) | ≥ 80 |
| Quarters enrolled (excl. summer) | 6 |
| Management Foundations | ≥ 15 units from ≥ 3 of 5 categories (Foundations+, Marketing, Operations, Strategy, Strategy Beyond Markets) |
| Quarter load | ≥ 8 units full time; ≤ 20 hard cap; first quarter is the fixed 16-unit core |
| Lottery behaviour | allocation stops at 15 units; units above 15 are added at open enrollment |
| Independent study (GSBGEN 390 etc.) | ≤ 4 units count toward the degree (see [`academics-gsbgen-390.md`](academics-gsbgen-390.md)) |
| Core courses | Managing Groups & Teams, Organizational Behavior, Leadership Lab, Leading with Values, Financial Accounting, Finance, OSM, Data & Decisions, Managerial Economics; core counts only in year 1 |
| Global Experience Requirement | status the student ticks (no data needed) |

## Data it uses (already in `data/academics/`)

| Need | Source file |
|---|---|
| Course units, titles, level | `courses.csv` |
| Section days/times, term, instructors | `sections.csv` (conflict detection, calendar) |
| Core area and level (base/accelerated/advanced) | `core-sections.csv` |
| Across-the-street options and popularity | `ats-courses-2024-25.csv` |
| GSBGEN 390 sponsors by quarter | `gsbgen390-sponsors.csv` |

## Data rule: no grades on the server

The spreadsheet also tracks each student's own grades, GPA and academic
standing. **That can't move to our database:** `CLAUDE.md` rule 1 forbids
storing grades, GPA or transcript data. Options:

- **Recommended for v1:** the planner stores only the plan (course codes,
  quarters, section choices). No grade fields at all.
- If GPA/standing math is wanted later, run it entirely in the browser
  (values typed in and kept in `localStorage`, never sent to the server), and
  get the team's OK first.

## Tables (proposal; shared migration, announce first)

```sql
plans (
  id          primary key,
  user_id     references users on delete cascade,  -- account deletion removes plans
  name        text not null default 'My plan',
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
)

plan_items (
  id          primary key,
  plan_id     references plans on delete cascade,
  quarter     text not null,          -- 'Autumn Y1' ... 'Spring Y2'
  course_code text not null,          -- 'STRAMGT 209' or ATS 'CS 106A'
  section     text,                   -- optional, for the calendar
  units       smallint not null check (units between 1 and 20),
  requirement text,                   -- e.g. 'Finance', 'Marketing' (MF category)
  unique (plan_id, quarter, course_code)
)
```

Plans are private to their owner. No grade, score or bid columns.

## Pages

| Route | What |
|---|---|
| `/academics/planner` | Six-quarter grid, unit totals, requirement progress |
| `/academics/planner/[quarter]` | Weekly calendar for one quarter with conflicts |
| Course page | "Add to plan" button |

Export to CSV in the template's Courses-tab column order so students can keep
using the spreadsheet.
