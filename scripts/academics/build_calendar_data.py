#!/usr/bin/env python3
"""Build the academic calendar JSON the Academics prototype reads.

Reads  data/academics/academic-calendar-2026-27.csv (transcribed from MyGSB's
       2026-27 GSB Academic Calendar, see data/academics/README.md)
Writes prototype/data/academics/calendar.json

For each row it adds a stable id (date plus a short hash of the row, used as
the .ics UID), an inclusive end date and a quarter id such as "autumn-2026".
For each quarter it records the first and last date listed and the span of
class days: from the earliest "first day" or "classes begin" row to the latest
"last day" row, both in the first_last_day category. A quarter without both
(Summer 2027 only lists its first day) gets no class span, and the page skips
its timeline.

Standard library only:
  python3 scripts/academics/build_calendar_data.py
"""

import csv
import hashlib
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "academics" / "academic-calendar-2026-27.csv"
OUT = ROOT / "prototype" / "data" / "academics" / "calendar.json"

CATEGORIES = ["first_last_day", "gsb_deadline", "university_deadline", "exams", "no_classes", "irregular", "program"]
SEASONS = ["Summer", "Autumn", "Winter", "Spring"]
FIRST = re.compile(r"\bfirst day\b|\bclasses begin\b", re.I)
LAST = re.compile(r"\blast day\b", re.I)


def row_id(start: str, end: str, category: str, event: str) -> str:
    digest = hashlib.sha1(f"{start}|{end}|{category}|{event}".encode()).hexdigest()[:8]
    return f"{start}-{digest}"


def main() -> int:
    with SRC.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    dates = []
    for n, r in enumerate(rows, start=2):
        start = r["start_date"].strip()
        end = r["end_date"].strip() or start
        season = r["quarter"].strip()
        category = r["category"].strip()
        event = " ".join(r["event"].split())
        if season not in SEASONS:
            sys.exit(f"line {n}: unknown quarter {season!r}")
        if category not in CATEGORIES:
            sys.exit(f"line {n}: unknown category {category!r}")
        if date.fromisoformat(end) < date.fromisoformat(start):
            sys.exit(f"line {n}: end date {end} is before start date {start}")
        year = date.fromisoformat(start).year
        dates.append({
            "id": row_id(start, end, category, event),
            "start": start,
            "end": end,
            "quarter": f"{season.lower()}-{year}",
            "category": category,
            "event": event,
            "_season": season,
            "_year": year,
            "_order": n,
        })

    ids = [d["id"] for d in dates]
    if len(ids) != len(set(ids)):
        sys.exit("two rows have the same id; make the rows distinct")

    dates.sort(key=lambda d: (d["start"], d["end"], d["_order"]))

    quarters = {}
    for d in dates:
        q = quarters.setdefault(d["quarter"], {
            "id": d["quarter"], "label": f"{d['_season']} {d['_year']}",
            "start": d["start"], "end": d["end"], "class_start": None, "class_end": None,
        })
        q["start"] = min(q["start"], d["start"])
        q["end"] = max(q["end"], d["end"])
        if d["category"] == "first_last_day":
            if FIRST.search(d["event"]):
                q["class_start"] = min(filter(None, [q["class_start"], d["start"]]))
            elif LAST.search(d["event"]):
                q["class_end"] = max(filter(None, [q["class_end"], d["end"]]))
    for q in quarters.values():
        if not (q["class_start"] and q["class_end"]):
            q["class_start"] = q["class_end"] = None

    for d in dates:
        for k in ("_season", "_year", "_order"):
            del d[k]

    out = {
        "source": "MyGSB 2026-27 GSB Academic Calendar",
        "accurate_as_of": "2026-07-24",
        "quarters": sorted(quarters.values(), key=lambda q: q["start"]),
        "dates": dates,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    spans = ", ".join(f"{q['label']} ({q['class_start'] or 'no'} to {q['class_end'] or 'class span'})" for q in out["quarters"])
    print(f"Wrote {len(dates)} dates in {len(quarters)} quarters to {OUT.relative_to(ROOT)}: {spans}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
