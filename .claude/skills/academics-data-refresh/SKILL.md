---
name: academics-data-refresh
description: Refresh the GSB OS Academics data in data/academics (course catalog, MyGSB course evaluations and comments, syllabi, elective round results, ATS guide, Carta ratings and reviews) for a new quarter or academic year, then re-run the Claude summaries and rebuild the app JSON. Use when the module owner asks to update, refresh, re-collect or extend the academics data, add a new term or year, or re-run the comment or syllabus summaries.
---

# Academics data refresh

Follow [docs/modules/academics-data-runbook.md](../../../docs/modules/academics-data-runbook.md).
Read it first, then the top of each script you run. This skill adds how to do
the browser steps as an agent, and where you must stop for the owner.

## Ground rules

- Read `CLAUDE.md` and the data rules in the runbook. No grades, GPA,
  transcripts or a student's own bids. Everything from MyGSB and Carta stays
  behind the site's Stanford login and is never committed: the exports stay
  local in `data/academics/` (excluded by `data/academics/.gitignore`), and
  raw syllabus text stays in `data/academics/raw/`. Only the app data and AI
  summaries built from them go into git.
- Work in a feature branch from `main` (for example
  `feature/academics-data-<term>`). Never push to `main`. Don't push or open a
  PR unless the owner asks.
- Never read, print or store cookies, session tokens or the signed-in
  student's name or email. The collectors read the token at request time.
  Don't add code that returns it.
- Don't move collected data through your own tool results. A collector's
  rows reach disk only through the save buttons the owner clicks. Poll
  progress with short status reads. Never return rows or CSV text.
- Claude summaries run on the Claude subscription of whoever runs them (`claude -p`).
  Never set or ask for an API key. Run `refresh.py summarize` as a dry run
  first and ask the owner before `--run`.
- Don't edit `lib/types.ts` or the shared migrations folder.

## Steps

1. **Where things stand.** Run `python3 scripts/academics/refresh.py status`
   and tell the owner which terms and years are there. Agree on which
   collectors to run this time (the runbook's "Each quarter" and "Each year"
   lists) and the values for each collector's settings block.

2. **Public data, if needed.** `python3 scripts/academics/refresh.py fetch --year <YYYY-YYYY>`.
   It needs network access to explorecourses.stanford.edu and
   docs.google.com and takes about a minute.

3. **Browser collectors.** Load the `anthropic-skills:built-in-browser` skill
   before the first browser step. Then, for each collector:
   1. Open the page named at the top of the collector in the built-in browser
      pane (for MyGSB, `https://mygsb.stanford.edu/group/course-research/course-listing`,
      for Carta, `https://carta-beta.stanford.edu/`). Sign-ins persist in the
      pane.
   2. **Stop for the owner if the page asks for a login** (SUNet, Duo). Ask
      them to sign in in the pane and tell you when they're done. Never type
      credentials yourself.
   3. Read the collector file, change only the settings block as agreed, and
      send the whole text with the pane's javascript tool. It returns
      `started: ...` at once and keeps running in the page. Tool calls time out
      after about 45 seconds, which is why the collectors never block.
   4. Poll with a short call such as
      `await new Promise(r => setTimeout(r, 30000)); window.__gsbos_status`
      until it says Done. If it says the session expired, ask the owner to
      reload the page (and sign in if asked), then send the same file again.
      It resumes from IndexedDB.
   5. **Stop for the owner to save the files.** The pane only saves downloads
      from the owner's own click. Ask them to click every save button in the
      panel in the top-left corner and tell you when the files are in
      `~/Downloads`. Don't click the save buttons yourself.
   6. Check `window.__gsbos_errors` (and `window.__gsbos_missing` for Carta)
      and report the counts. Keep the contents out of the chat.
   If an auto-mode or permission check blocks a call to an internal endpoint,
   explain what the call does and let the owner decide. Don't look for a way
   around it.

4. **Import.** `python3 scripts/academics/refresh.py import --from ~/Downloads --dry-run`,
   show the owner the before and after row counts, then run it without
   `--dry-run`. A new term should only add rows. If a file shrinks, stop and
   find out why. The import deletes the exports from `~/Downloads` once they're
   merged, since they hold login-only data. Only pass `--keep` if the owner
   asks for it.

5. **Summaries.** `python3 scripts/academics/refresh.py stale`, then
   `python3 scripts/academics/refresh.py summarize` (dry run). Tell the owner
   how many courses would go to Claude. Check `claude auth status` shows a
   signed-in Claude account. With the owner's go-ahead, run
   `python3 scripts/academics/refresh.py summarize --run`. On a usage limit it
   stops and keeps finished courses. Re-run later.

6. **Build and test.** `python3 scripts/academics/refresh.py build`, then
   `python3 scripts/academics/refresh.py test`.

7. **Wrap up.** Update the row counts and dates in `data/academics/README.md`.
   Run `git status` and make sure no CSV listed in
   `data/academics/.gitignore`, nothing under `data/academics/raw/` and no
   downloaded export is staged. Commit on the feature branch only if the owner
   asks, with a message that says which terms were added.

## When something doesn't match

- If a collector's output columns differ from the CSVs, the import refuses the
  file. Fix the collector and collect again. Leave the CSVs as they are.
- If MyGSB or Carta changed an endpoint, read the site's own script
  (`/o/cl-ce-course-react-web/js/index.js` on MyGSB) to find the new call, the
  way the first collection did. Tell the owner before changing a collector.
- After an import, `refresh.py stale` lists the courses whose comment count,
  terms or latest syllabus changed. Those are the ones to summarize again.
