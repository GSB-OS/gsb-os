#!/usr/bin/env python3
"""Build the professor JSON the Academics prototype reads.

Writes prototype/data/academics/:
  professors.json             index: one object per professor, for the directory
  professors/<slug>.json      detail: everything the professor page shows

A professor gets a page when they teach a course in 2026-27
(course_professors.csv) or appear in the official evaluations
(course-evaluations-2024-26.csv). Evaluations name professors as
"J Kepler" (first initial and surname), so each name is matched to a full
name from professors.csv or gsbgen390-sponsors.csv: same first initial and
same surname, after removing accents and punctuation. When two people fit,
the one teaching that course in 2026-27 wins. Names that still match no one
get a slug built the way fetch_public_data.py builds one, from the name as
written ("S Catz" becomes s-catz).

Only public catalog facts and official per-term aggregates go in. No comment
text and nothing about any individual student. Run after build_app_data.py,
because course titles and slugs come from prototype/data/academics/courses.json:
  python3 scripts/academics/build_professors.py
"""

import csv
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"
OUT = ROOT / "prototype" / "data" / "academics"

QUARTERS = ["Autumn", "Winter", "Spring", "Summer"]
# Letters NFKD can't split into a base letter plus an accent.
SPECIAL = str.maketrans({"ø": "o", "Ø": "O", "æ": "ae", "Æ": "AE", "ß": "ss", "ł": "l", "Ł": "L", "đ": "d", "Đ": "D"})


def read(name):
    with open(DATA / name, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def slugify(s):
    """Same as slugify() in fetch_public_data.py."""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def tokens(name):
    """'Jesper Sørensen' -> ['jesper', 'sorensen']. Mirrors normalizeName() in lib/academics/professors.ts."""
    s = unicodedata.normalize("NFKD", name.translate(SPECIAL)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).split()


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def label_2026(term):
    """'2026-2027 Winter' -> ('Winter', 'Winter 2027')."""
    year, q = term.split()
    y1, y2 = year.split("-")
    return q, f"{q} {y1 if q == 'Autumn' else y2}"


def eval_term(term):
    """'Spring 2024-2025' -> ('Spring 2025', sort key (2025, 2))."""
    m = re.match(r"(\w+) (\d{4})-(\d{4})", term)
    q, y1, y2 = m.groups()
    year = int(y1) if q == "Autumn" else int(y2)
    return f"{q} {year}", (year, QUARTERS.index(q) if q in QUARTERS else 0)


def label_key(label):
    """'Winter 2025' -> (2025, 1), for sorting quarter labels in time order."""
    q, year = label.split()
    return (int(year), QUARTERS.index(q))


def matcher(candidates, teaching):
    """Build match(name, course_code), which returns the slug for a 'J Kepler'-style name, or None."""
    by_surname = defaultdict(list)
    for slug, full in candidates.items():
        t = tokens(full)
        for k in range(1, len(t)):
            by_surname[tuple(t[-k:])].append((t[0][0], slug))

    def match(name, code=None):
        t = tokens(name)
        if len(t) < 2:
            return None
        hits = sorted({s for ini, s in by_surname.get(tuple(t[1:]), []) if ini == t[0][0]})
        if len(hits) > 1 and code:
            hits = [s for s in hits if code in teaching.get(s, set())]
        return hits[0] if len(hits) == 1 else None

    return match


def main():
    profs = {r["slug"]: r["name"] for r in read("professors.csv")}
    sponsors = defaultdict(list)
    candidates = dict(profs)
    for r in read("gsbgen390-sponsors.csv"):
        candidates.setdefault(r["professor_slug"], r["name"])
        sponsors[r["professor_slug"]].append(label_2026(r["term"]))
    teaching = defaultdict(set)
    taught_now = defaultdict(lambda: defaultdict(list))  # slug -> code -> [(quarter, label)]
    for r in read("course_professors.csv"):
        teaching[r["professor_slug"]].add(r["course_code"])
        taught_now[r["professor_slug"]][r["course_code"]].append(label_2026(r["term"]))
    app_courses = {c["code"]: c for c in json.loads((OUT / "courses.json").read_text())}
    titles = {r["code"]: r["title"] for r in read("courses.csv")}
    for r in read("mygsb-catalog-2024-27.csv"):
        titles.setdefault(r["course_code"], r["title"])
    evals = read("course-evaluations-2024-26.csv")
    for r in evals:
        titles.setdefault(r["course_code"], r["title"])

    def course_ref(code):
        c = app_courses.get(code)
        return {"code": code, "title": (c or {}).get("title") or titles.get(code) or code, "slug": c["slug"] if c else None}

    match = matcher(candidates, teaching)

    # Evaluation rows per professor. Unmatched names get a generated slug.
    names = {}  # slug -> display name
    aliases = defaultdict(set)
    ev_rows = defaultdict(list)
    matched_names, unmatched_names = set(), set()
    for r in evals:
        name = r["instructor"].strip()
        slug = match(name, r["course_code"])
        if slug:
            matched_names.add(name)
        else:
            unmatched_names.add(name)
            slug = slugify(name)
            if slug in candidates:
                sys.exit(f"generated slug {slug} for {name!r} collides with a real professor")
            # Show "f pearman" as "F Pearman". The slug and alias keep the name as written.
            names.setdefault(slug, name.title() if name == name.lower() else name)
        aliases[slug].add(name)
        label, key = eval_term(r["term"])
        ev_rows[slug].append({
            **course_ref(r["course_code"]), "term": label, "_key": key,
            "comments": int(r["comments"] or 0),
            "content": num(r["content_avg"]), "teaching": num(r["teaching_avg"]), "learning": num(r["learning_avg"]),
            "dist": {k: [num(r[f"{k}_pct_{n}"]) or 0 for n in range(1, 6)] for k in ("content", "teaching", "learning")},
        })

    # Teaching history from the MyGSB listing, 2024-25 and 2025-26 only. 2026-27 comes from ExploreCourses.
    history = defaultdict(lambda: defaultdict(set))
    for r in read("mygsb-catalog-2024-27.csv"):
        if r["academic_year"] == "2026-2027":
            continue
        y1, y2 = r["academic_year"].split("-")
        label = f'{r["quarter"]} {y1 if r["quarter"] == "Autumn" else y2}'
        for name in (n.strip() for n in r["instructors"].split(";")):
            slug = match(name, r["course_code"]) or (slugify(name) if name in unmatched_names else None)
            if slug:
                history[slug][r["course_code"]].add(label)

    page_slugs = set(taught_now) | set(ev_rows)
    for slug in page_slugs:
        names.setdefault(slug, candidates.get(slug) or slug)

    # Short "J Kepler" aliases help course pages link names, but only when no one else shares them.
    short = defaultdict(set)
    for slug in page_slugs:
        t = names[slug].split()
        if len(t) >= 2:
            short[f"{t[0][0]} {' '.join(t[1:])}"].add(slug)
            short[f"{t[0][0]} {t[-1]}"].add(slug)
    for alias, slugs in short.items():
        if len(slugs) == 1:
            aliases[next(iter(slugs))].add(alias)

    (OUT / "professors").mkdir(parents=True, exist_ok=True)
    for old in (OUT / "professors").glob("*.json"):
        old.unlink()
    index = []
    for slug in sorted(page_slugs):
        rows = sorted(ev_rows.get(slug, []), key=lambda e: (e["code"], e["_key"]))
        for e in rows:
            del e["_key"]
        now = []
        for code, terms in sorted(taught_now.get(slug, {}).items()):
            qs = sorted(set(terms), key=lambda t: QUARTERS.index(t[0]))
            now.append({**course_ref(code), "quarters": [q for q, _ in qs], "terms": [lab for _, lab in qs]})
        quarters = sorted({q for c in now for q in c["quarters"]}, key=QUARTERS.index)
        sp = sorted(set(sponsors.get(slug, [])), key=lambda t: QUARTERS.index(t[0]))
        name = names[slug]
        # Sort by surname: the evaluation name gives it reliably ("J Suarez Serrato"), else the last word.
        ev_name = next((a for a in sorted(aliases[slug]) if a in matched_names | unmatched_names), None)
        surname = " ".join(ev_name.split()[1:]) if ev_name else name.split()[-1]
        summary = {
            "slug": slug,
            "name": name,
            "sort_name": f"{surname} {name}".lower(),
            "full_name_known": slug in candidates,
            "aliases": sorted(aliases[slug] | {name}),
            "courses_2026_27": [{k: c[k] for k in ("code", "title", "slug", "quarters")} for c in now],
            "quarters_2026_27": quarters,
            "rating": {
                "content": mean([e["content"] for e in rows]),
                "teaching": mean([e["teaching"] for e in rows]),
                "learning": mean([e["learning"] for e in rows]),
            },
            "eval_terms": len(rows),
            "eval_courses": len({e["code"] for e in rows}),
            "comment_count": sum(e["comments"] for e in rows),
            "sponsor_390": [q for q, _ in sp],
            # Other courses they taught in 2024-26, so the directory search finds them too.
            "past_courses": [course_ref(code) for code in sorted(({e["code"] for e in rows} | set(history.get(slug, {}))) - {c["code"] for c in now})],
        }
        index.append(summary)
        detail = {
            **summary,
            "teaching_2026_27": now,
            "sponsor_390_terms": [lab for _, lab in sp],
            "evaluations": rows,
            "history_2024_26": [
                {**course_ref(code), "terms": sorted(terms, key=label_key)}
                for code, terms in sorted(history.get(slug, {}).items())
            ],
        }
        (OUT / "professors" / f"{slug}.json").write_text(json.dumps(detail, indent=1, ensure_ascii=False) + "\n")
    (OUT / "professors.json").write_text(json.dumps(index, ensure_ascii=False) + "\n")

    teachers = sum(1 for p in index if p["courses_2026_27"])
    rated = sum(1 for p in index if p["eval_terms"])
    eval_only = [p for p in index if not p["courses_2026_27"]]
    print(f"{len(index)} professor pages: {teachers} teaching in 2026-27, {rated} with evaluations, "
          f"{len(eval_only)} evaluation-only ({sum(1 for p in eval_only if not p['full_name_known'])} without a full name)")
    print(f"evaluation names: {len(matched_names)} matched to a full name, {len(unmatched_names)} unmatched: "
          + ", ".join(sorted(unmatched_names)))
    unmatched_rows = sum(1 for r in evals if r["instructor"].strip() in unmatched_names)
    print(f"evaluation rows: {len(evals) - unmatched_rows} matched, {unmatched_rows} unmatched")


if __name__ == "__main__":
    main()
