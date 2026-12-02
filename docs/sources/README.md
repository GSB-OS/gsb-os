# Academics data sources

Reference material and data sources for the Academics module (see
[`../modules/academics.md`](../modules/academics.md)). Everything we import
must follow the data rules in [`../../CLAUDE.md`](../../CLAUDE.md): public
course information only, **no grades or grade distributions, no personal bid
points or bid results**, and nothing about professors beyond their name and
the courses they teach.

## Files in this folder

| File | What it is |
|---|---|
| `survival-guide-academics-notes.md` | Our own notes on chapter 13 (Academics) of *The Stanford GSB Unofficial Survival Guide* (Class of 2026, Nikhil Jain): curriculum, placement exams, the registration lottery, Super Round, across-the-street courses, grading rules. Paraphrased, with page references. |
| `gsbgen-390-student-playbook.txt` | A classmate's step-by-step GSBGEN 390 guide (eligibility, proposal, sponsor emails), shared publicly in Google Docs and linked from the survival guide. Background only. |
| `mba-course-planner-template.xlsx` | Blank student-made MBA course planner (graduation rules for students entering 2026–27). Reference design for the planner, see [`../modules/academics-planner.md`](../modules/academics-planner.md). |

**The survival guide itself is not in the repo.** It's shared with the GSB
community for personal, non-commercial use and asks not to be republished, and
it lists classmates' email addresses and phone numbers. Ask a classmate for the
current copy and keep it locally (`docs/sources/.gitignore` excludes it). Don't
copy its text into the site. Paraphrase general advice with credit, as the
notes file does.

## Where each kind of data comes from

| Data | Source | Access | Method |
|---|---|---|---|
| Course catalog: code, title, description, units, terms, sections, schedule, instructors | ExploreCourses (explorecourses.stanford.edu) | Public | Official XML API: `search?view=xml-20200810&filter-departmentcode-<SUBJ>=on&filter-coursestatus-Active=on&academicYear=20262027&q=<SUBJ>`. GSB subjects: ACCT, ALP, FINANCE, GSBGEN, HRMGT, MGTECON, MKTG, OB, OIT, POLECON, STRAMGT. |
| Core / foundations section list with area, level, section, instructor, meeting time | MyGSB master core spreadsheet (linked from the guide, p. 80) | Public link | Google Sheets CSV export |
| Elective section list with instructor, meeting time, range of open seats | MyGSB master electives spreadsheet (guide, p. 80) | Public link | Google Sheets CSV export |
| Professors (name, courses) | Derived from the two sources above | Public | Join on instructor name |
| GSB course listing, course registration pages, historical elective results (round each course closed in) | MyGSB (mygsb.stanford.edu) | SUNet login | Built-in browser with the owner signed in |
| Stanford Course Insights, Carta | MyGSB / carta-beta.stanford.edu | SUNet login | Built-in browser; Carta has a JSON API (`/api/search?query=`) that needs a session |
| Student reviews, workload | OnCourse (oncourse.college) | Account login | Link to it; don't copy (another student project's user content) |
| Library course research guides | gsb.stanford.edu/library | Public | Page is for faculty requesting guides; low value for v1 |

| ATS guide: every across-the-street course GSB students have taken, with how many MBA students took it | MyGSB document `ats-guide-1252-1256` (guide, p. 82) | SUNet login | Done, kept locally: `ats-courses-2024-25.csv` |
| GSBGEN 390 rules, deadlines, sponsors | MyGSB GSBGEN 390 page + ExploreCourses | Login / public | Done: `docs/modules/academics-gsbgen-390.md`, `data/academics/gsbgen390-sponsors.csv` |
| Course evaluations, allocation ("closed in round N") history | MyGSB Course Research Tool (`/group/course-research/course-listing`) | SUNet login | Done 2026-11-10 with the owner's session and approval, kept locally: `course-evaluations-2024-26.csv`, `evaluation-comments-2024-26.csv`, `elective-rounds-closed-2025-26.csv` |
| ATS course hours and ratings | Carta (carta-beta.stanford.edu) | SUNet login | Done, kept locally: `ats-carta.csv`, `ats-carta-ratings-by-term.csv`, `ats-carta-reviews.csv`. Carta has **no grade distributions** for any course, and no ratings or hours for GSB courses. |

**Login-only data stays out of git.** Everything marked SUNet login above is
kept on the module owner's machine and never committed (see
[`../../data/academics/README.md`](../../data/academics/README.md)). The repo
holds only what the site needs from it: course-level aggregates and AI
summaries.

**AI summaries run on a personal Claude subscription.** Evaluation comments
and syllabi go to Claude through `scripts/academics/claude_cli.py` on the
module owner's account. On 2026-12-02 the owner decided to keep doing this for
now, as an accepted risk (security audit SA-22, issue #62). The decision, what
is still unverified and when to revisit it are in
[`../../AI-CONSENT.md`](../../AI-CONSENT.md#decision-2026-12-02-security-audit-sa-22-issue-62).

**Team decision still needed before this goes in the database.** The module
owner chose to collect official course evaluation scores and "closed in round
N" history. These are course-level aggregates,
not any one student's grades or bids, but `CLAUDE.md` rule 1 and the module
plan say "no grades" and "no bid results", so clarify the rule with the team
before seeding them. They come from Stanford-login-only systems, so they must
only ever be shown behind the site's Stanford login. Grade distributions
weren't collected: no source we can reach has them (Carta's are empty).
Individual students' grades, bids or allocations are never imported.

Public data lives in [`../../data/academics/`](../../data/academics/).
