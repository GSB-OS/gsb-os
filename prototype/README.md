# GSB OS prototype (Academics)

> Every Academics page now runs in the shared app at the repo root
> (`app/academics/`), behind the Stanford login. Make changes there. This
> prototype only stays so the original pages can still run on a laptop.

A clickable Next.js prototype for the Week 8 checkpoint. **Academics is working**
on real course data; Home, Announcements, Events, Marketplace and Rideshare are
**placeholders** so the navigation can be demonstrated. Every page marks which is
which.

It lives in its own folder so it doesn't collide with the shared foundation
(auth, database, layout) that Yerbatyr owns; Academics pages move into the
real app once that exists.

## Run it

```bash
cd prototype
npm install
npm run dev        # http://127.0.0.1:3000, on this laptop only
```

`npm test` runs the unit tests (`node --test`), `npm run lint` runs ESLint and
`npm run build` prerenders every course page. `npm start` serves the build, but
only with `PROTOTYPE_ALLOW_PRODUCTION=1` set (see the last section).

`npm run dev`, `npm start` and the end-to-end test server listen on 127.0.0.1
only, so nobody else on your network can open the prototype (#67). Don't
remove `-H 127.0.0.1` from those commands.

## End-to-end tests

Browser tests use Playwright and live in `tests/e2e/`. They build the app,
start it on port 3201 and run every spec twice, once in desktop Chrome and once
at phone width (Pixel 5).

```bash
npx playwright install chromium   # once
npm run test:e2e
npx playwright show-report        # after a failure
```

Expected values come from `data/academics/*.json`, so the tests keep working
when the data is rebuilt. They cover these flows.

- The catalog lists every course and shows the course count.
- Search by course code or subject narrows the list, and a search with no match shows the empty state.
- Each toggle, the Core tab and the quarter filter show exactly the courses the data says they should.
- Both sorts change the order, and clicking a card opens its course page.
- A course page shows ratings, the At a glance tiles with their sources, the syllabus section and the ratings table.
- A course with no syllabus and a course with no evaluations show their empty states.
- Unknown courses and modules show the not-found page, and the placeholder pages render.
- No page scrolls sideways, and dark mode gives the page a dark background.
- An axe scan of the catalog and one course page, in light and dark mode, finds no serious or critical issues.

## Data

The app reads JSON from `prototype/data/academics/`, which is committed. It's
generated from the CSVs in `/data/academics`. The public ones are in git, and
the Stanford-internal exports (evaluations, comments, lottery history) stay on
the module owner's machine (see that folder's README). Without them the build
script stops instead of overwriting the committed JSON:

```bash
python3 scripts/academics/build_app_data.py      # from the repo root
```

`scripts/academics/build_calendar_data.py` builds `calendar.json` for the academic
calendar page from the same folder. `npm run data` runs both.

The JSON holds per-course aggregates only: ratings, official properties,
comment *counts* per topic and the AI summary. No comment text is copied in.
The across-the-street data follows the same rule. `build_ats_data.py` (also run
by `npm run data`) writes Carta ratings, hours and professors by term to
`data/academics/ats/` and never reads the written Carta reviews, so no review
text is copied in.

### AI summaries of student comments

`scripts/academics/summarize_comments.py` sends each course's evaluation comments
to Claude and saves themes, pros and cons, workload, tips and yes/no properties
(cold calling, group projects, final exam, ...) to
`/data/academics/insights/<slug>.json`. It runs through Claude Code's headless
mode (`claude -p`) signed in with your own Claude account, so it uses your
Claude subscription. There is no API key anywhere, and the script removes
`ANTHROPIC_API_KEY` from the environment for each call.

```bash
claude auth login                                                    # once, with your Claude account
python3 scripts/academics/summarize_comments.py --limit 5            # check the output first
python3 scripts/academics/summarize_comments.py --jobs 3             # the rest; skips finished courses
python3 scripts/academics/build_app_data.py
```

If `claude` isn't on your PATH, set `CLAUDE_BIN` to the Claude Code binary (the
script also finds the copy bundled with the Claude desktop app on a Mac).

## Course planner

`/academics/planner` lays out the two years quarter by quarter and checks the
plan against the MBA graduation rules, quarter unit limits and 2026-27 class
times. The rules and their sources are in
[`docs/modules/academics-planner.md`](../docs/modules/academics-planner.md). The
plan stays in the browser and never holds grades. Its data comes from

```bash
python3 scripts/academics/build_planner_data.py   # from the repo root, after build_app_data.py
```

## Important: Stanford-internal data

Evaluation scores, comment-derived insights and Carta ratings come from
SUNet-only systems, and this prototype has no login. Two checks keep it on a
laptop (#46).

- `proxy.ts` answers every request with a short "Not available" page (HTTP
  404) when the prototype runs as a production server (`NODE_ENV` is
  `production`, as with `next start`). `npm run dev` isn't affected. To run
  `next start` on your own laptop on purpose, set `PROTOTYPE_ALLOW_PRODUCTION=1`.
  The end-to-end tests set it for their server.
- `next.config.ts` stops `next build` with an error when `VERCEL` is set, so a
  Vercel project pointed at `prototype/` can't deploy it.

The logic for both is in `lib/production-guard.ts`, with tests in
`tests/guard/`. Students use these pages in the shared app at the repo root,
behind the Stanford sign-in.
