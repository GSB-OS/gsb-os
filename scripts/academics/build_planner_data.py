#!/usr/bin/env python3
"""Build the course planner's data file: prototype/data/academics/planner.json.

Reads the committed CSVs in data/academics/ plus the app's courses.json (for the
core and Management Foundations labels that build_app_data.py already works
out) and writes one compact file the planner page loads:

- every MBA-level GSB course with its unit range, grading basis, requirement and
  the 2026-27 sections it meets in (days, times, dates), for conflict checks
- every across-the-street course GSB students took in 2024-25, with Carta hours
  and rating where Carta has them

Standard library only. Run after build_app_data.py:
  python3 scripts/academics/build_planner_data.py
"""

import csv
import json
import re
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"
APP = ROOT / "prototype" / "data" / "academics"
OUT = APP / "planner.json"

YEAR = "2026-2027"
QUARTERS = ["Autumn", "Winter", "Spring", "Summer"]

# The nine first-year core requirements, keyed by the group names the catalog uses.
CORE_REQUIREMENT = {
    "Managing Groups & Teams": "Managing Groups & Teams",
    "Organizational Behavior": "Organizational Behavior",
    "Leadership Laboratory": "Leadership Laboratory",
    "Leading with Values": "Leading with Values",
    "Financial Accounting": "Financial Accounting",
    "Finance": "Finance",
    "Optimization & Simulation Modeling": "Optimization & Simulation Modeling",
    "Data Analysis and Decision Making": "Data & Decisions",
    "Data Analysis & Decision Making (D&D)": "Data & Decisions",
    "Managerial Economics": "Managerial Economics",
}

# Management Foundations has five categories. Human resources, information
# management and macroeconomics courses sit in Foundations+.
MF_CATEGORY = {
    "Marketing": "Marketing",
    "Operations": "Operations",
    "Strategy": "Strategy",
    "Strategy Beyond Markets": "Strategy Beyond Markets",
    "Foundations+": "Foundations+",
    "Information Management": "Foundations+",
    "Human Resource Management": "Foundations+",
    "Macroeconomics": "Foundations+",
}

# Independent study counts toward the degree only up to a cap (see the planner rules).
INDEPENDENT_STUDY = {"GSBGEN 390", "GSBGEN 393"}


def hhmm(t):
    """'10:00:00 AM' -> '10:00' (24-hour). Empty stays empty."""
    t = (t or "").strip()
    if not t:
        return ""
    return datetime.strptime(t, "%I:%M:%S %p").strftime("%H:%M")


def iso(d):
    """'Sep 22, 2026' -> '2026-09-22'."""
    d = (d or "").strip()
    return datetime.strptime(d, "%b %d, %Y").strftime("%Y-%m-%d") if d else ""


def basis(grading, pass_fail):
    """Letter, pf (pass/fail only) or either."""
    if pass_fail == "P/F Mandatory" or grading == "GSB Pass/Fail":
        return "pf"
    if pass_fail == "P/F Not Allowed":
        return "letter"
    if pass_fail == "P/F Allowed" or "LTR/PF" in grading:
        return "either"
    return "letter"


def units_range(lo, hi, fallback):
    try:
        lo, hi = int(lo), int(hi)
    except ValueError:
        lo = hi = int(fallback or 0)
    return [lo, max(lo, hi)]


def main():
    app = {c["code"]: c for c in json.loads((APP / "courses.json").read_text())}
    catalog = {r["code"]: r for r in csv.DictReader(open(DATA / "courses.csv", newline=""))}

    sections = {}
    for r in csv.DictReader(open(DATA / "sections.csv", newline="")):
        year, _, quarter = r["term"].partition(" ")
        if year != YEAR or quarter not in QUARTERS:
            continue
        sections.setdefault(r["course_code"], {}).setdefault(quarter, []).append({
            "section": r["section"],
            "days": [d[:3] for d in r["days"].split()],
            "start": hhmm(r["start_time"]),
            "end": hhmm(r["end_time"]),
            "from": iso(r["start_date"]),
            "to": iso(r["end_date"]),
            "professors": [p.strip() for p in r["instructors"].split(";") if p.strip()],
            "pass_fail": r["pass_fail"],
        })

    courses = []
    codes = sorted({c for c, r in catalog.items() if r["level"] == "mba"} | set(app), key=lambda c: (c.split()[0], c))
    for code in codes:
        r = catalog.get(code, {})
        a = app.get(code, {})
        secs = sections.get(code, {})
        pf_rules = {s["pass_fail"] for q in secs.values() for s in q if s["pass_fail"]}
        pass_fail = "P/F Mandatory" if "P/F Mandatory" in pf_rules else (
            "P/F Allowed" if "P/F Allowed" in pf_rules else ("P/F Not Allowed" if pf_rules else ""))
        category = a.get("category") or "Elective"
        group = a.get("group") or ""
        courses.append({
            "code": code,
            "slug": a.get("slug") or r.get("slug") or re.sub(r"[^a-z0-9]+", "-", code.lower()).strip("-"),
            "title": a.get("title") or r.get("title", ""),
            "units": units_range(r.get("units_min", ""), r.get("units_max", ""), a.get("units")),
            "kind": "core" if category == "Core" else ("foundations" if category == "Management Foundations" else "elective"),
            "core": CORE_REQUIREMENT.get(group) if category == "Core" else None,
            "mf": MF_CATEGORY.get(group) if category == "Management Foundations" else None,
            "level": a.get("level"),
            "basis": basis(r.get("grading", ""), pass_fail),
            "independent": code in INDEPENDENT_STUDY,
            "sections": {q: [{k: v for k, v in s.items() if k != "pass_fail"} for s in secs[q]] for q in QUARTERS if q in secs},
        })

    carta = {r["course_code"]: r for r in csv.DictReader(open(DATA / "ats-carta.csv", newline=""))}
    ats = []
    for r in csv.DictReader(open(DATA / "ats-courses-2024-25.csv", newline="")):
        code = f"{r['subject']} {r['number']}"
        c = carta.get(code, {})
        digits = re.match(r"\d+", r["number"])
        ats.append({
            "code": code,
            "title": r["title"].title() if r["title"].isupper() else r["title"],
            "units": units_range(*(r["units"].split("-") + [r["units"]])[:2], r["units"]) if r["units"] else [3, 3],
            "quarters": [q.strip() for q in r["quarters"].split(",") if q.strip()],
            "gsb_students": int(r["gsb_students"] or 0),
            "number": int(digits.group()) if digits else None,
            "hours": float(c["avg_hours_per_week"]) if c.get("avg_hours_per_week") else None,
            "rating": float(c["avg_rating_all_terms"]) if c.get("avg_rating_all_terms") else None,
        })

    OUT.write_text(json.dumps({
        "year": YEAR,
        "built": datetime.now().strftime("%Y-%m-%d"),
        "courses": courses,
        "ats": ats,
    }, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(courses)} GSB courses, {len(ats)} across-the-street courses")


if __name__ == "__main__":
    main()
