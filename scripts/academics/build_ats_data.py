#!/usr/bin/env python3
"""Build the across-the-street (ATS) JSON the Academics prototype reads.

Reads from data/academics/:
  ats-courses-2024-25.csv         the 450 non-GSB courses GSB students took in 2024-25
  ats-carta.csv                   Carta summary per course (hours, rating, latest term)
  ats-carta-ratings-by-term.csv   Carta rating history per course, term and professor
  ats-carta-reviews.csv           Carta student reviews with their term

Writes to prototype/data/academics/:
  ats-courses.json     index for the catalog page (stats plus one object per course)
  ats/<slug>.json      detail for each course page (rating history, professors
                       by term, and the 100 most recent reviews)

Carta reviews are Stanford-internal. Review text is copied as is (no summaries),
capped at 100 per course, and the app shows it only on local runs until the site
sits behind the Stanford login. Cross-listed courses share one Carta page, so
reviews are deduped on term + text within each course.

Standard library only:
  python3 scripts/academics/build_ats_data.py
"""

import csv
import json
import re
import statistics
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"
OUT = ROOT / "prototype" / "data" / "academics"
DETAIL_DIR = OUT / "ats"

MAX_REVIEWS = 100
QUARTER_ORDER = {"Autumn": 0, "Winter": 1, "Spring": 2, "Summer": 3}

# Words in the registrar's short titles that stay as written when title-casing.
KEEP_UPPER = {
    "AI", "US", "U.S.", "VC", "NLP", "GIS", "CPI", "TCM", "IP", "CEO", "HIV", "MBA", "LA",
    "I", "II", "III", "IV", "2D", "3D", "E^3", "ESG", "UX", "CS", "STEM", "GSB", "PP", "ALW",
}
SMALL = {"a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with"}


def read(name):
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def slugify(code):
    return re.sub(r"[^a-z0-9]+", "-", code.lower()).strip("-")


def title_case(raw):
    """'HIST OF WEST AFRC FASH AND SUS' -> 'Hist of West Afrc Fash and Sus'."""
    def part(p, first):
        if p.upper() in KEEP_UPPER:
            return p
        if p.upper() == "LLMS":
            return "LLMs"
        if re.fullmatch(r"\d+(ST|ND|RD|TH)", p):
            return p.lower()
        if not first and p.lower() in SMALL:
            return p.lower()
        return re.sub(r"[A-Za-z][A-Za-z']*", lambda m: m.group(0)[0].upper() + m.group(0)[1:].lower(), p)

    out = []
    for i, word in enumerate(raw.split()):
        first = i == 0 or out[-1].endswith(":")
        # Hyphens, slashes and commas join parts that each get the same rules.
        pieces = re.split(r"([-/,:;?()]+)", word)
        out.append("".join(x if j % 2 else part(x, first and j == 0) for j, x in enumerate(pieces)))
    return " ".join(out)


def term_key(term):
    """'Winter 2022-2023' -> sortable int (academic year * 4 + quarter)."""
    quarter, years = term.split()
    return int(years.split("-")[0]) * 4 + QUARTER_ORDER[quarter]


def term_label(term):
    """Carta's 'Winter 2022-2023' -> 'Winter 2023' (Autumn is in the first calendar year)."""
    quarter, years = term.split()
    start = int(years.split("-")[0])
    return f"{quarter} {start if quarter == 'Autumn' else start + 1}"


def course_number(number):
    m = re.match(r"\d+", number)
    return int(m.group(0)) if m else None


def num(value, cast=float):
    return cast(value) if value not in ("", None) else None


def main():
    courses = read("ats-courses-2024-25.csv")
    carta = {r["course_code"]: r for r in read("ats-carta.csv")}

    by_term = defaultdict(lambda: defaultdict(list))
    for r in read("ats-carta-ratings-by-term.csv"):
        by_term[r["course_code"]][r["term"]].append(
            {"name": r["instructor"], "rating": float(r["avg_rating"]), "n": int(r["num_ratings"])}
        )

    reviews = defaultdict(list)
    seen = defaultdict(set)
    for r in read("ats-carta-reviews.csv"):
        text = r["review"].strip()
        key = (r["term"], text)
        if not text or key in seen[r["course_code"]]:
            continue
        seen[r["course_code"]].add(key)
        reviews[r["course_code"]].append(r)

    # Cross-listed courses share one Carta page: same set of reviews under each code.
    codes = {f"{c['subject']} {c['number']}" for c in courses}
    groups = defaultdict(list)
    for code in codes:
        if seen[code]:
            groups[frozenset(seen[code])].append(code)
    shares = {}
    for members in groups.values():
        for code in members:
            shares[code] = sorted((m for m in members if m != code), key=str)

    all_unique_reviews = set()
    for code in codes:
        all_unique_reviews |= seen[code]

    index = []
    DETAIL_DIR.mkdir(parents=True, exist_ok=True)
    for old in DETAIL_DIR.glob("*.json"):
        old.unlink()

    for c in courses:
        code = f"{c['subject']} {c['number']}"
        slug = slugify(code)
        k = carta.get(code)
        n = course_number(c["number"])
        summary = {
            "code": code,
            "slug": slug,
            "title": title_case(c["title"]),
            "subject": c["subject"],
            "units": c["units"].replace(" - ", "–"),
            "quarters": [q.strip() for q in c["quarters"].split(",")],
            "gsb_students": int(c["gsb_students"]),
            "counts_toward_degree": n is not None and n >= 100,
            "rating": num(k["avg_rating_all_terms"]) if k else None,
            "num_ratings": num(k["num_ratings_all_terms"], int) if k else 0,
            "hours": num(k["avg_hours_per_week"]) if k else None,
            "review_count": len(reviews[code]),
        }
        terms = []
        for term in sorted(by_term[code], key=term_key, reverse=True):
            profs = by_term[code][term]
            # Carta repeats a co-taught section's rating under each professor, so
            # count each (rating, n) pair once when totaling the term.
            sections = {(p["rating"], p["n"]) for p in profs}
            total = sum(n for _, n in sections)
            terms.append({
                "term": term_label(term),
                "rating": round(sum(r * n for r, n in sections) / total, 2) if total else None,
                "n": total,
                "professors": profs,
            })
        if terms:
            summary["num_ratings"] = sum(t["n"] for t in terms)
        index.append(summary)
        recent = sorted(reviews[code], key=lambda r: term_key(r["term"]), reverse=True)[:MAX_REVIEWS]
        detail = {
            **summary,
            "latest_term": term_label(k["latest_rated_term"]) if k and k["latest_rated_term"] else None,
            "latest_rating": num(k["latest_term_rating"]) if k else None,
            "latest_professors": [p.strip() for p in k["latest_term_instructors"].split(";") if p.strip()] if k else [],
            "terms": terms,
            "reviews": [{"term": term_label(r["term"]), "text": r["review"].strip()} for r in recent],
            "shares_carta_with": [{"code": s, "slug": slugify(s)} for s in shares.get(code, [])],
        }
        (DETAIL_DIR / f"{slug}.json").write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")) + "\n")

    hours = [c["hours"] for c in index if c["hours"] is not None]
    stats = {
        "courses": len(index),
        "enrollments": sum(c["gsb_students"] for c in index),
        "with_ratings": sum(1 for c in index if c["rating"] is not None),
        "reviews": len(all_unique_reviews),
        "median_hours": round(statistics.median(hours), 1),
    }
    index.sort(key=lambda c: (-c["gsb_students"], c["code"]))
    (OUT / "ats-courses.json").write_text(
        json.dumps({"stats": stats, "courses": index}, ensure_ascii=False, indent=1) + "\n"
    )
    print(f"Wrote {len(index)} ATS courses: {stats}")


if __name__ == "__main__":
    main()
