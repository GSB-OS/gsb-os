# GSB OS prototype (Academics)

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
npm run dev        # http://localhost:3000
```

`npm test` runs the unit tests (`node --test`), `npm run lint` runs ESLint and
`npm run build` prerenders every course page.

## Data

The app reads JSON from `prototype/data/academics/`, generated from the CSVs in
`/data/academics` (see that folder's README for sources):

```bash
python3 scripts/academics/build_app_data.py      # from the repo root
```

The JSON holds per-course aggregates only: ratings, official properties,
comment *counts* per topic and the AI summary. No comment text is copied in.

### AI summaries of student comments

`scripts/academics/summarize_comments.py` sends each course's evaluation comments
to Claude (`claude-opus-5-5`, structured output) and saves themes, pros and cons,
workload, tips and yes/no properties (cold calling, group projects, final exam,
...) to `/data/academics/insights/<slug>.json`. It needs Python 3.10+ and your own
Anthropic credentials; never commit a key.

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r scripts/academics/requirements.txt
export ANTHROPIC_API_KEY=...    # or `ant auth login`
.venv/bin/python scripts/academics/summarize_comments.py --limit 5   # check output first
.venv/bin/python scripts/academics/summarize_comments.py             # the rest
python3 scripts/academics/build_app_data.py
```

Until it's run, STRAMGT 353 and OIT 274 show **sample** summaries (written by
hand in the same format and labeled "Sample"); other courses show a placeholder.

## Important: Stanford-internal data

Evaluation scores and comment-derived insights come from SUNet-only systems.
This prototype has no login, so **run it locally only. Don't deploy it publicly**
until it sits behind the shared Stanford login.
