#!/usr/bin/env python3
"""Build the sponsor list for the GSBGEN 390 page of the Academics prototype.

Reads data/academics/gsbgen390-sponsors.csv (one row per professor and
quarter, from ExploreCourses) and writes
prototype/data/academics/gsbgen390-sponsors.json with one entry per professor
and the 2026-27 quarters they're listed for, plus a count per quarter.

Standard library only, run from the repo root:
  python3 scripts/academics/build_gsbgen390.py
"""

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "academics" / "gsbgen390-sponsors.csv"
OUT = ROOT / "prototype" / "data" / "academics" / "gsbgen390-sponsors.json"

YEAR = "2026-2027"
QUARTERS = ["Autumn", "Winter", "Spring"]
SLUG = re.compile(r"^[a-z0-9-]+$")


def main() -> int:
    sponsors: dict[str, dict] = {}
    with SRC.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            year, _, quarter = row["term"].strip().partition(" ")
            slug = row["professor_slug"].strip()
            name = row["name"].strip()
            if year != YEAR or quarter not in QUARTERS:
                print(f"skipping unexpected term {row['term']!r}", file=sys.stderr)
                continue
            if not SLUG.match(slug) or not name:
                print(f"skipping bad row {row!r}", file=sys.stderr)
                continue
            entry = sponsors.setdefault(slug, {"slug": slug, "name": name, "quarters": []})
            if quarter not in entry["quarters"]:
                entry["quarters"].append(quarter)

    people = sorted(sponsors.values(), key=lambda s: (s["name"].lower(), s["slug"]))
    for p in people:
        p["quarters"].sort(key=QUARTERS.index)

    out = {
        "year": "2026-27",
        "source": "ExploreCourses, GSBGEN 390 sections",
        "counts": {q: sum(q in p["quarters"] for p in people) for q in QUARTERS},
        "sponsors": people,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # One sponsor per line keeps the file short and the diffs readable.
    head = json.dumps({k: v for k, v in out.items() if k != "sponsors"}, ensure_ascii=False)[:-1]
    rows = ",\n  ".join(json.dumps(p, ensure_ascii=False) for p in people)
    OUT.write_text(f'{head}, "sponsors": [\n  {rows}\n]}}\n', encoding="utf-8")
    counts = ", ".join(f"{q} {n}" for q, n in out["counts"].items())
    print(f"wrote {OUT.relative_to(ROOT)}: {len(people)} sponsors ({counts})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
