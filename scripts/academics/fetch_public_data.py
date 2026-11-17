#!/usr/bin/env python3
"""Fetch public GSB course data for the Academics module.

Sources (no login needed, see docs/sources/README.md):
  1. ExploreCourses XML API: every active course in the GSB subjects for one
     academic year, with sections, schedules and instructors.
  2. The MyGSB master core and electives spreadsheets (public Google Sheets).

Writes to data/academics/:
  courses.csv            one row per course (code, title, description, units, ...)
  sections.csv           one row per section per term (schedule, enrollment, attributes)
  professors.csv         one row per teaching instructor (name + slug only)
  course_professors.csv  who teaches what, per term
  gsbgen390-sponsors.csv faculty listed as GSBGEN 390 sponsors, per term
  core-sections.csv      the MyGSB core/foundations spreadsheet, as downloaded
  elective-sections.csv  the MyGSB electives spreadsheet, as downloaded
  meta.json              when and from where the data was fetched

Standard library only. Usage:
  python3 scripts/academics/fetch_public_data.py [--year 2026-2027]
"""

import argparse
import csv
import io
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

GSB_SUBJECTS = {
    "ACCT": "Accounting",
    "ALP": "Action Learning Programs",
    "BUSGEN": "Business General Pathways",
    "FINANCE": "Finance",
    "GSBGEN": "GSB General & Interdisciplinary",
    "GSBGID": "GSB Interdisciplinary",
    "HRMGT": "Human Resource Management",
    "MGTECON": "Economic Analysis & Policy",
    "MKTG": "Marketing",
    "OB": "Organizational Behavior",
    "OIT": "Operations, Information & Technology",
    "POLECON": "Political Economics",
    "STRAMGT": "Strategic Management",
}

SHEETS = {
    "core-sections.csv": "1TaMnniH55jBKXgt_j_2vUhUdgkI8lo9doitKqhDgc6Q",
    "elective-sections.csv": "1zro9Zg6IKZw3b7NFnZTHD7bPYwAw6InGWidgcyg9ayU",
}

EC_URL = "https://explorecourses.stanford.edu/search"
USER_AGENT = "gsb-os-academics-import/1.0 (student class project)"
# Instructor roles that mean "teaches the course". GP (grading proxy) and
# similar administrative roles are left out.
TEACHING_ROLES = {"PI", "SI"}
# Independent study and thesis/dissertation "sections" are one placeholder per
# faculty member (GSBGEN 390 alone has ~500). They aren't real class meetings
# and would link every professor to those courses, so they're skipped.
SKIP_COMPONENTS = {"INS", "T/D"}


def level_for(number: str, career: str) -> str:
    """undergrad / mba / phd, from the course number (GSB convention)."""
    digits = re.match(r"\d+", number)
    n = int(digits.group()) if digits else 0
    if career == "UG" or n < 200:
        return "undergrad"
    return "phd" if n >= 600 else "mba"

OUT = Path(__file__).resolve().parents[2] / "data" / "academics"


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read()
        except Exception as exc:  # network hiccup: retry, then give up
            if attempt == 2:
                raise RuntimeError(f"Could not fetch {url}: {exc}") from exc
            time.sleep(2 * (attempt + 1))
    raise AssertionError("unreachable")


def text(el, tag: str) -> str:
    found = el.find(tag)
    if found is None or found.text is None:
        return ""
    return " ".join(found.text.split())


def slugify(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def clean_description(s: str) -> str:
    # The API flattens paragraph breaks into literal "nnn" sequences.
    s = re.sub(r"(?<=[.!?:)\"'])n{2,}(?=[A-Z(\"'])", "\n\n", s)
    return s.strip()


def fetch_subject(subject: str, year: str) -> ET.Element:
    params = {
        "view": "xml-20200810",
        "q": subject,
        f"filter-departmentcode-{subject}": "on",
        "filter-coursestatus-Active": "on",
        "academicYear": year.replace("-", ""),
        "page": "0",
    }
    return ET.fromstring(get(EC_URL + "?" + urllib.parse.urlencode(params)))


def instructor_name(i) -> str:
    first, last = text(i, "firstName"), text(i, "lastName")
    return f"{first} {last}".strip() if (first or last) else text(i, "name")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--year", default="2026-2027", help="academic year, e.g. 2026-2027")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)

    courses, sections = {}, []
    professors, course_profs = {}, set()
    sponsors = set()  # GSBGEN 390 sponsors: (term, slug, name)

    for subject, area in GSB_SUBJECTS.items():
        root = fetch_subject(subject, args.year)
        n = 0
        for c in root.iter("course"):
            if text(c, "subject") != subject:
                continue  # the text search can match cross-listed courses
            code = f"{subject} {text(c, 'code')}"
            admin = c.find("administrativeInformation")
            terms = set()
            for s in c.iter("section"):
                if code == "GSBGEN 390":
                    # Each 390 "section" is one faculty member open to sponsor
                    # an individual research project that quarter.
                    for i in s.iter("instructor"):
                        if text(i, "role") in TEACHING_ROLES:
                            name = instructor_name(i)
                            sponsors.add((text(s, "term"), slugify(name), name))
                if text(s, "component") in SKIP_COMPONENTS:
                    continue
                term = text(s, "term")
                terms.add(term)
                attrs = {text(a, "name"): text(a, "description") for a in s.iter("attribute")}
                sched = s.find("schedules/schedule")
                teach = []
                for i in s.iter("instructor"):
                    if text(i, "role") not in TEACHING_ROLES:
                        continue
                    name = instructor_name(i)
                    slug = slugify(name)
                    professors[slug] = name
                    teach.append(name)
                    course_profs.add((code, slug, term))
                sections.append({
                    "course_code": code,
                    "term": term,
                    "section": text(s, "sectionNumber"),
                    "component": text(s, "component"),
                    "instructors": "; ".join(dict.fromkeys(teach)),
                    "days": " ".join(text(sched, "days").split()) if sched is not None else "",
                    "start_time": text(sched, "startTime") if sched is not None else "",
                    "end_time": text(sched, "endTime") if sched is not None else "",
                    "location": text(sched, "location") if sched is not None else "",
                    "start_date": text(sched, "startDate") if sched is not None else "",
                    "end_date": text(sched, "endDate") if sched is not None else "",
                    "units": text(s, "units"),
                    "enrolled": text(s, "numEnrolled"),
                    "capacity": text(s, "maxEnrolled"),
                    "waitlist": text(s, "numWaitlist"),
                    "enroll_status": text(s, "enrollStatus"),
                    "open_to": attrs.get("AAPP", ""),
                    "format": attrs.get("AMOD", ""),
                    "grading_breakdown": attrs.get("AGRA", ""),
                    "pass_fail": attrs.get("APFA", ""),
                    "exams": attrs.get("AEXA", ""),
                    "projects": attrs.get("APPR", ""),
                    "attendance": attrs.get("AATT", ""),
                    "capacity_note": attrs.get("ACAP", ""),
                    "cross_listed": attrs.get("ACLC", ""),
                    "csi_certificate": "yes" if "ACER" in attrs else "",
                    "notes": text(s, "notes"),
                })
            courses[code] = {
                "code": code,
                "slug": slugify(code),
                "subject": subject,
                "number": text(c, "code"),
                "area": area,
                "title": text(c, "title"),
                "description": clean_description(text(c, "description")),
                "units_min": text(c, "unitsMin"),
                "units_max": text(c, "unitsMax"),
                "grading": text(c, "grading"),
                "career": text(admin, "academicCareer") if admin is not None else "",
                "level": level_for(text(c, "code"),
                                   text(admin, "academicCareer") if admin is not None else ""),
                "terms_offered": "; ".join(sorted(t for t in terms if t)),
                "year": args.year,
            }
            n += 1
        print(f"{subject:8} {n:4} courses", file=sys.stderr)
        time.sleep(0.5)  # be polite to the API

    def write(name, rows, fields):
        with open(OUT / name, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(rows)

    course_rows = sorted(courses.values(), key=lambda r: (r["subject"], r["number"]))
    write("courses.csv", course_rows, list(course_rows[0]))
    sections.sort(key=lambda r: (r["course_code"], r["term"], r["section"]))
    write("sections.csv", sections, list(sections[0]))
    write("professors.csv",
          [{"slug": k, "name": v} for k, v in sorted(professors.items())], ["slug", "name"])
    write("course_professors.csv",
          [{"course_code": c, "professor_slug": p, "term": t} for c, p, t in sorted(course_profs)],
          ["course_code", "professor_slug", "term"])

    write("gsbgen390-sponsors.csv",
          [{"term": t, "professor_slug": s, "name": n} for t, s, n in sorted(sponsors)],
          ["term", "professor_slug", "name"])

    for name, sheet_id in SHEETS.items():
        data = get(f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=csv")
        rows = list(csv.reader(io.StringIO(data.decode("utf-8"))))
        (OUT / name).write_bytes(data)
        print(f"{name}: {len(rows)} rows ({rows[0][0] if rows else ''})", file=sys.stderr)

    meta = {
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "academic_year": args.year,
        "sources": {
            "explorecourses": EC_URL + " (view=xml-20200810)",
            **{k: f"https://docs.google.com/spreadsheets/d/{v}" for k, v in SHEETS.items()},
        },
        "counts": {
            "courses": len(course_rows),
            "sections": len(sections),
            "professors": len(professors),
            "course_professor_terms": len(course_profs),
            "gsbgen390_sponsor_terms": len(sponsors),
        },
    }
    (OUT / "meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(json.dumps(meta["counts"]), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
