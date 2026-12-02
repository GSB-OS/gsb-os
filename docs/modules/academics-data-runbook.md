# Academics data runbook

How the Academics data in [`data/academics/`](../../data/academics/) was
collected, and how the next owner refreshes it each quarter and adds a new
academic year on top of what's there. The module plan is in
[`academics.md`](academics.md), the sources and access rules in
[`../sources/README.md`](../sources/README.md).

There are three kinds of data, and each needs a different kind of work.

1. **Public data** comes from the ExploreCourses XML API and two public
   Google Sheets. A Python script fetches it. No login.
2. **Login-only data** comes from MyGSB and Carta, which need a SUNet login.
   Small JavaScript collectors run inside the owner's signed-in browser tab,
   call the same internal JSON endpoints the sites' own pages call, and end
   with save buttons the owner clicks. A Python script merges the saved files
   into the CSVs.
3. **Claude summaries** of the evaluation comments and the syllabi run through
   the Claude subscription of whoever runs it, with `claude -p`. Then a script builds the
   JSON the app reads.

[`scripts/academics/refresh.py`](../../scripts/academics/refresh.py) runs the
steps in order and stops where the owner has to act. The Claude Code skill in
[`.claude/skills/academics-data-refresh/`](../../.claude/skills/academics-data-refresh/SKILL.md)
walks an agent through the same steps.

## Data rules

These come from [`CLAUDE.md`](../../CLAUDE.md) and the sources README. They
apply to every refresh.

- No grades, GPA, transcripts or grade distributions. No student's own bid
  points, bids or allocations. The elective round file is course-level (the
  round a section filled in), and the evaluation scores are course-level
  averages. The team still has to confirm these two are fine under rule 1
  before they are seeded into the database (see the sources README).
- Professors are a name and the courses they teach. Nothing else about them.
- Everything from MyGSB and Carta is Stanford-internal. It is shown only
  behind the site's Stanford login. The prototype has no login, so it runs
  locally only.
- Raw syllabus text stays on the owner's machine in `data/academics/raw/`,
  which git ignores. Syllabi are faculty course materials. Only the facts
  Claude extracts from them are committed.
- Claude runs on the Claude subscription of whoever runs the scripts, through `claude -p`.
  [`claude_cli.py`](../../scripts/academics/claude_cli.py) removes
  `ANTHROPIC_API_KEY` and similar variables before every call, so no API key
  is ever used. Every step that calls Claude is a dry run until you ask for it.
- Never copy session tokens, cookies, emails or names of the signed-in student
  into code, files, commits or chat. The collectors read the session token
  from the page at the moment of each request and never store it.
- Work on a feature branch (`feature/academics-...`). Never commit to `main`.

### What never goes into git

- **Every file that came from a Stanford login or a class-only link.** That's
  every row marked SUNet or Class link in the table below. They live in
  `data/academics/` on the owner's machine, and
  [`data/academics/.gitignore`](../../data/academics/.gitignore) excludes them.
  Committing them would redistribute login-only data. The repo holds only what
  the site needs from them: the app data in `prototype/data/academics/`
  (course-level aggregates) and the AI summaries.
- `data/academics/raw/` (raw syllabus text), also ignored.
- The survival guide. It asks not to be republished and lists classmates'
  contact details. `docs/sources/.gitignore` excludes it.
- The files the collectors save to `~/Downloads`. The import deletes them once
  they're merged (pass `--keep` to keep them).
- Any PDF downloaded from MyGSB (ATS guide, academic calendar, syllabi).
- Tokens, cookies, `.env.local`. gitleaks runs on every commit and push. Never
  turn it off.

## Every data file

Files marked SUNet or Class link are local only. A new owner collects them
again with their own login, using the steps below, before running
`build_app_data.py`. Without them it stops instead of overwriting the
committed app data.

| File | Source | Login | How it's made | When to refresh | Rows are matched on |
|---|---|---|---|---|---|
| `courses.csv` | ExploreCourses XML API | No | `fetch_public_data.py` | Once a year, when the next year's courses are posted. Re-run any time for fresher enrollment. | Replaced whole for the year |
| `sections.csv` | ExploreCourses | No | `fetch_public_data.py` | With `courses.csv` | Replaced whole for the year |
| `professors.csv`, `course_professors.csv` | ExploreCourses | No | `fetch_public_data.py` | With `courses.csv` | Replaced whole for the year |
| `gsbgen390-sponsors.csv` | ExploreCourses (GSBGEN 390 sections) | No | `fetch_public_data.py` | With `courses.csv` | Replaced whole for the year |
| `core-sections.csv`, `elective-sections.csv` | MyGSB master spreadsheets (Google Sheets shared by link) | Class link | `fetch_public_data.py` | Once a year. Check the sheet IDs in the script still point to the current sheets. | Replaced as downloaded |
| `meta.json` | The fetch script | No | `fetch_public_data.py` | With `courses.csv` | Rewritten |
| `mygsb-catalog-2024-27.csv` | MyGSB Course Research listing | SUNet | `browser/mygsb-catalog.js` | Each quarter | Year + quarter + course + section |
| `course-evaluations-2024-26.csv` | MyGSB Course Research evaluations | SUNet | `browser/mygsb-evaluations.js` | Each quarter, once the last quarter's evaluations show | Course + instructor + term. The copy with more comments wins. |
| `evaluation-comments-2024-26.csv` | MyGSB Course Research evaluations | SUNet | `browser/mygsb-evaluations.js` | With the evaluations | Every field except instructors. Instructors of a shared comment are merged. |
| `raw/syllabi-2025-27.json` (local only) | MyGSB syllabus PDFs, text read in the page with pdf.js | SUNet | `browser/mygsb-syllabi.js` | Each quarter, before bidding | Syllabus URL. Sections are added to the ones listed. |
| `elective-rounds-closed-2025-26.csv` | MyGSB historical elective registration results | SUNet | `browser/mygsb-elective-rounds.js` | Once a year, when MyGSB posts the year's results | Round + quarter + course + section |
| `ats-courses-2024-25.csv` | MyGSB ATS guide PDF | SUNet | `browser/mygsb-ats-guide.js` | Once a year, when a new guide is posted | One file per guide year, replaced whole |
| `ats-carta.csv` | Carta course pages | SUNet | `browser/carta.js` | Once a year, after the ATS guide | Course |
| `ats-carta-ratings-by-term.csv` | Carta course pages | SUNet | `browser/carta.js` | With `ats-carta.csv` | Course. Carta sends a course's whole history, so it's replaced as a block. |
| `ats-carta-reviews.csv` | Carta reviews | SUNet | `browser/carta.js` | With `ats-carta.csv` | Course, replaced as a block |
| `academic-calendar-2026-27.csv` | MyGSB academic calendar PDF | SUNet | Typed in by hand | Once a year, new file per year | One file per year |
| `insights/<slug>.json` | Claude, from the comments | Claude account | `summarize_comments.py` | After new comments | Course. Redone when its comment count or terms change. |
| `syllabi/<slug>.json` | Claude, from the raw syllabi | Claude account | `summarize_syllabi.py` | After new syllabi | Course. Redone when its most recent syllabus changes. |
| `prototype/data/academics/` | All of the above | No | `build_app_data.py` | After any change above | Rebuilt whole |

The year ranges in the file names record when each file was first collected.
Keep the names when you add a new term or year: `build_app_data.py`, the two
summarizers and the import script all read these exact names. If the team
wants new names, rename them in one commit together with every script that
reads them and with `data/academics/README.md`.

## Each quarter

About an hour, most of it waiting for the collectors.

1. **Check where things stand.**

   ```bash
   python3 scripts/academics/refresh.py status
   ```

2. **Refresh the public data** if enrollment numbers should be fresh. It
   overwrites the current year's public files.

   ```bash
   python3 scripts/academics/refresh.py fetch --year 2026-2027
   ```

3. **Run the MyGSB collectors** in the owner's signed-in browser (see
   [Running a collector](#running-a-collector)). Before pasting each file,
   edit the settings block at its top.

   | Collector | Settings to change |
   |---|---|
   | `mygsb-evaluations.js` | `LISTING_YEARS` (newest first) and `ONLY_TERMS` set to the quarter that just ended, e.g. `['Autumn 2026-2027']`. Leave `ONLY_TERMS` empty to re-collect every term MyGSB keeps. |
   | `mygsb-catalog.js` | `YEARS` |
   | `mygsb-syllabi.js` | `YEARS`, and `CORE_ROLE` (`MBA1` or `MBA2`, whichever the signed-in student is) |

4. **Import what was saved.** Look at the dry run first.

   ```bash
   python3 scripts/academics/refresh.py import --from ~/Downloads --dry-run
   python3 scripts/academics/refresh.py import --from ~/Downloads
   ```

   Each line says how many rows a file had before and after. A new term should
   only add rows. If a file shrank, stop and look: only the Carta files and an
   ATS guide year are ever replaced as blocks.

5. **Summarize new and changed courses with Claude.** The plan is a dry run.

   ```bash
   python3 scripts/academics/refresh.py stale        # which courses, and why
   python3 scripts/academics/refresh.py summarize    # prints the exact commands
   claude auth status                                # your Claude account, signed in
   python3 scripts/academics/refresh.py summarize --run
   ```

   One request per course goes against the subscription's usage limits. If a
   limit is hit, the summarizer stops and keeps what it finished. Run the same
   command later to continue. To redo one course by hand:

   ```bash
   python3 scripts/academics/summarize_comments.py --only "STRAMGT 353" --force
   python3 scripts/academics/summarize_syllabi.py --only "STRAMGT 353" --force
   ```

6. **Build the app data and run the tests.**

   ```bash
   python3 scripts/academics/refresh.py build
   python3 scripts/academics/refresh.py test
   ```

7. **Verify** (see [How to check the result](#how-to-check-the-result)), update
   the row counts and dates in [`data/academics/README.md`](../../data/academics/README.md),
   then commit on a feature branch and open a PR.

`python3 scripts/academics/refresh.py all --from ~/Downloads` runs steps 4 to 6
in one go and pauses for the browser step. Add `--year 2026-2027` to start with
step 2, and `--run-claude` to let step 5 call Claude.

## Each year

Do these on top of the quarterly steps, in this order.

1. **New public year.** Once ExploreCourses lists the next year (usually in the
   spring), run `refresh.py fetch --year 2027-2028`. This replaces
   `courses.csv`, `sections.csv`, `professors.csv`, `course_professors.csv`,
   `gsbgen390-sponsors.csv` and `meta.json` with the new year. The old year
   stays in git history. Check that the spreadsheet IDs in `SHEETS` in
   `fetch_public_data.py` still point to the current master spreadsheets (the
   survival guide and MyGSB link to them).
2. **The app's year labels.** `build_app_data.py` names the current year's
   fields `offered_2026_27`, `instructors_2026_27` and `sections_2026_27`, and
   lists the Autumn core in `AUTUMN_CORE`. The prototype reads those names.
   When the public year changes, update the names in the script and the
   prototype together, and check `AUTUMN_CORE` against the new Autumn Quarter
   Overview.
3. **Elective round results.** When MyGSB posts the new Historical Elective
   Registration Results, set `EXPECT_YEAR` in `mygsb-elective-rounds.js`, run
   it on any MyGSB page and import. New rounds are added after last year's.
4. **ATS guide.** Find the new guide's document link on MyGSB, set `DOC_PATH`
   and `YEAR` in `mygsb-ats-guide.js`, run it and import. It becomes
   `ats-courses-<year>.csv` next to the older guides. Look at
   `window.__gsbos_skipped` in the console for lines the parser didn't take.
5. **Carta.** Print the course list and paste it into `CODES` in `carta.js`:

   ```bash
   python3 scripts/academics/refresh.py carta-codes > /tmp/codes.js   # or --ats-file for one guide
   ```

   Run it on carta-beta.stanford.edu. It waits between requests because Carta
   rate-limits, so 450 courses take about 20 minutes. Import the three files.
6. **Academic calendar.** Open the new calendar PDF on MyGSB (the 2026-27 one
   was `/documents/d/mygsb/2026-27-gsb-academic-calendar`) and type it into a
   new `academic-calendar-<year>.csv` with the same columns and categories as
   `academic-calendar-2026-27.csv`. It's a designed one-page layout, so text
   extraction scrambles it. It was read visually and typed in.

### Adding a year without losing history

- The import only adds or updates rows. It never deletes a course, a term or a
  comment that isn't in the new download. MyGSB keeps about two years of
  evaluations and drops older ones, so collecting every quarter is what keeps
  the history. Our CSVs keep every term ever collected.
- Carta and the ATS guide are the exceptions. A course collected again from
  Carta replaces that course's rating history and reviews, because Carta
  always sends the full history. An ATS guide replaces only the file for its
  own year.
- Running the import twice with the same files changes nothing.
- If something looks wrong after an import, `git diff --stat data/academics`
  shows it, and `git checkout -- data/academics/<file>` puts a file back.

## Running a collector

The collectors are in [`scripts/academics/browser/`](../../scripts/academics/browser/).
Each is one file you paste whole. Each starts with a settings block and a
comment saying which page to open.

1. Open the page in a browser tab and sign in with SUNet. MyGSB collectors
   need the Course Research page (`/group/course-research/course-listing`),
   except the elective rounds and ATS guide, which work on any MyGSB page.
   `carta.js` works on any Carta page.
2. Paste the file into the devtools console (or have the agent send it with
   its javascript tool). It returns at once and keeps working. A panel in the
   top-left corner shows progress. `window.__gsbos_status` holds the same text.
3. When the panel says Done, click every save button. The files go to
   `~/Downloads`. Browsers only save files from a real click, so this step
   is always the owner's.
4. If the panel says the session expired (MyGSB answers HTTP 403 once the
   page's session token is stale), reload the page, sign in again if asked and
   paste the same file again. Progress is kept in IndexedDB, so it continues
   where it stopped. Set `RESET = true` to start over.
5. Once every save button has been clicked, the collector deletes its IndexedDB
   database, so nothing it collected stays in the browser. The panel also has a
   Clear saved data button for a run you give up on. The data stays in memory
   until you close the tab, so close it after saving.

What each collector calls:

| Collector | Endpoints |
|---|---|
| `mygsb-catalog.js` | `POST /o/mygsb/gsb/clce/get/course-listing` (electives), `POST /o/mygsb/gsb/clce/multi/filter/get-courses-response` with `section_type` `CoreAutmn` or `CoreAndDistribution` and `role` `MBA1` or `MBA2` |
| `mygsb-evaluations.js` | The two listings above, then `GET .../get-course-details/section-information` (its `courseEvaluationResponse.teachTimeBySection` lists every instructor and term with evaluations), then `GET .../get-course-evaluation/instructor/teaching-time-information` per instructor and term |
| `mygsb-syllabi.js` | The two listings, `section-information` (its `section_syllabus` field), then each syllabus link. pdf.js reads the text (see below). |
| `mygsb-elective-rounds.js` | `GET /o/admin-config/gsb/clce/get-all-allocation-results` |
| `mygsb-ats-guide.js` | The guide's MyGSB document link, read with pdf.js (see below) |
| `carta.js` | `GET /api/courses/codes/<CODE>/` and `GET /api/reviews/?course_id=<id>` with the `Authorization: Token ...` header Carta's own page sends, built from its `authToken` cookie |

Safety rules the collectors follow (SA-23, SA-39):

- pdf.js is pinned to 4.10.38 on cdnjs (CVE-2024-4367 is fixed from 4.2.67).
  Each of its two files is fetched with a SHA-384 integrity hash, so the
  browser refuses a file that changed, and only then runs from a local blob:
  URL. `isEvalSupported` is off. To move to another version, change both URLs
  in the `PDFJS` settings and compute each hash from the exact file with
  `curl -s <url> | openssl dgst -sha384 -binary | openssl base64 -A`.
- Every CSV cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage
  return gets a leading apostrophe, so opening an export in Excel or Sheets
  can't run a formula from a review. `import_browser_exports.py` takes the
  apostrophe off, so the stored data is unchanged.
- `scripts/academics/tests/test_browser_collectors.py` checks all three rules.

Every MyGSB call adds `p_auth=Liferay.authToken`, as the site's own scripts do.
Things learned the first time:

- MyGSB hides the Autumn core (Finance, Accounting, OSM, OB, Leadership Labs)
  from MBA2 accounts. An MBA1 owner can collect its evaluations and catalog
  rows. An MBA2 owner can't.
- A few evaluations come back empty. The collector notes them in
  `window.__gsbos_errors` and moves on (28 in the first run).
- Carta answers HTTP 429 when asked too fast. `carta.js` waits 1.2 seconds
  before each request and doubles the wait on a 429, up to a minute.
- Courses missing from Carta answer 404 and are listed in
  `window.__gsbos_missing` (15 of 450 the first time). Carta has no grade
  distributions, and no ratings or hours for GSB courses.
- An agent's safety checks may stop a call to an internal endpoint (the
  allocation results call was stopped once). The owner decides whether to
  approve it.

## The import step

[`scripts/academics/import_browser_exports.py`](../../scripts/academics/import_browser_exports.py)
recognizes each saved file by its columns, so the name doesn't matter. It
refuses any file with a column that looks like grades, GPA, bids, emails,
phone numbers or addresses, and writes nothing in that case. The cleanup rules
are the same ones used to build today's files.

- Comment IDs and like counts are dropped if a file has them. Comment text is
  trimmed.
- A comment that appears under several co-taught sections becomes one row
  with every instructor listed.
- Carta reviews have whitespace collapsed, and empty reviews are dropped.
- In `ats-carta.csv`, repeated instructor names are collapsed, and a staff
  list longer than six names becomes the first two plus "and course staff".
  The first time, CS 231N's list of 12 was shortened by hand to the two lead
  instructors. The rule keeps the first two Carta lists instead.

## How to check the result

- `refresh.py status` shows the terms in the evaluations, the years in the
  catalog and how many summaries are new or out of date. The new term should
  be there.
- The import's dry run shows every file it would touch. Only the files you
  meant to refresh should change.
- `refresh.py test` runs the unit tests, including one that re-imports all of
  today's data and checks nothing moves.
- `build_app_data.py` prints how many courses have comments, LLM insights and
  syllabus facts. Compare with the README numbers.
- Open a few course pages in the prototype (`cd prototype && npm run dev`),
  including one that only has new-term data.
- `git status` shows nothing under `data/academics/raw/`.

## How the first collection was done (November 2026)

For the record, so the next owner knows what the scripts reproduce. All of
it ran on 2026-11-10 and 2026-11-11 in the owner's signed-in tab in Claude's
built-in browser pane.

- Public data came from `fetch_public_data.py --year 2026-2027`.
- The ATS guide and academic calendar PDFs were opened from MyGSB. The guide
  was parsed in the page with pdf.js into `ats-courses-2024-25.csv`. The
  calendar was rendered as an image and typed in.
- Elective round results came from the allocation results endpoint in one
  call.
- Evaluations were collected twice, electives first and then core and
  Management Foundations, and merged. That gave 514 instructor-terms and
  8,236 comments from 186 courses.
- The catalog came from the same listings for 2024-25 to 2026-27.
- Carta was collected for the 450 ATS courses in two passes. The first pass
  hit rate limits, which is why `carta.js` now waits before every request.
- Syllabus links came from the section details, and pdf.js read 242 PDFs.
- Results were kept in IndexedDB or sessionStorage and saved with save buttons
  the owner clicked. Then `summarize_comments.py` and `summarize_syllabi.py`
  ran on a team member's own Claude subscription, and `build_app_data.py` built the
  app JSON.

The collectors in `scripts/academics/browser/` are cleaned-up versions of the
code that ran then, with settings at the top, saved progress and save buttons.
They haven't been run in this form yet. The first owner to use them should
check the output against the current files with the import's dry run.
