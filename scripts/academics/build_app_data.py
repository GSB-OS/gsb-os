#!/usr/bin/env python3
"""Build the JSON the Academics prototype reads, from the CSVs in data/academics/.

Writes prototype/data/academics/ (what the Next.js prototype reads):
  courses.json        index: one object per course, for the catalog page
  courses/<slug>.json detail: everything the course page shows

Per course it joins: the catalog (ExploreCourses + MyGSB listing), 2026-27
sections with official properties (exams, projects, attendance, grading
weights), evaluation scores by instructor and term, lottery round history, and
"comment signals": how many written evaluation comments mention cold calling,
group projects, exams, workload and so on, with simple negation handling.
If data/academics/insights/<slug>.json exists (from summarize_comments.py), the
LLM summary is merged in, and data/academics/syllabi/<slug>.json (from
summarize_syllabi.py) adds the syllabus facts.

No comment text is copied into the app data: only counts and the LLM's
paraphrased summary. Standard library only:
  python3 scripts/academics/build_app_data.py
"""

import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"
OUT = ROOT / "prototype" / "data" / "academics"
INSIGHTS = DATA / "insights"
SYLLABI = DATA / "syllabi"

# Comment signals: (id, label, positive pattern, negated pattern or None).
# Negated patterns catch "no cold calling", "there was no final", etc.
NEG = r"(?:no|never|not|n't|without|zero|free of)\W+(?:\w+\W+){0,3}?"
SIGNALS = [
    ("cold_calling", "Cold calling", r"cold[\s-]?call", NEG + r"cold[\s-]?call"),
    ("group_projects", "Group projects", r"group (?:project|work|assignment|paper)|team (?:project|assignment)", NEG + r"group (?:project|work)"),
    ("final_exam", "Final exam", r"final exam|take[\s-]home final|in[\s-]class final", NEG + r"final exam"),
    ("midterm", "Midterm", r"mid[\s-]?term", NEG + r"mid[\s-]?term"),
    ("light_workload", "Light workload", r"low[\s-]lift|light (?:work)?load|light course|not (?:a lot|much) of work|manageable (?:work)?load|easy a\b|chill class", None),
    ("heavy_workload", "Heavy workload", r"heavy (?:work)?load|time[\s-]consuming|a lot of work|lots of work|workload (?:is|was) (?:heavy|high|intense)|very demanding|super intense", None),
    ("readings", "Lots of reading", r"a lot of reading|lots of reading|heavy reading|reading load|readings? (?:are|were|was) (?:long|heavy)", None),
    ("cases", "Case method", r"\bcases?\b|case[\s-]based|case method", None),
    ("guest_speakers", "Guest speakers", r"guest speaker|guests? (?:were|are)|guest lectur|protagonists?", None),
    ("practical", "Practical", r"practical|applicable|real[\s-]world|hands[\s-]on|actionable", None),
    ("quantitative", "Quantitative", r"quant|math|excel|modeling|modelling|statistics|coding|python", None),
    ("discussion", "Discussion-heavy", r"discussion|participation|debate", None),
]
COMPILED = [(i, l, re.compile(p, re.I), re.compile(n, re.I) if n else None) for i, l, p, n in SIGNALS]


# Autumn MBA1 core, by requirement and level (Base, Accelerated, Advanced). MyGSB
# hides the Autumn core listing from MBA2 accounts, so it comes from the Autumn
# Quarter Overview (see docs/sources/mba-course-planner-template.xlsx, Autumn tab).
AUTUMN_CORE = {
    "OB 205": ("Managing Groups & Teams", None),
    "ACCT 210": ("Financial Accounting", "Base"), "ACCT 213": ("Financial Accounting", "Accelerated"),
    "ACCT 311": ("Financial Accounting", "Advanced"),
    "FINANCE 201": ("Finance", "Base"), "FINANCE 205": ("Finance", "Accelerated"),
    "FINANCE 305": ("Finance", "Advanced"), "FINANCE 343": ("Finance", "Advanced"),
    "OB 206": ("Organizational Behavior", None),
    "OIT 245": ("Optimization & Simulation Modeling", "Base"),
    "OIT 247": ("Optimization & Simulation Modeling", "Accelerated"),
    "OIT 248": ("Optimization & Simulation Modeling", "Advanced"),
    "OB 209": ("Leadership Laboratory", None),
    "GSBGEN 208": ("Leading with Values", None),
}


# Stanford-internal exports. They stay on the module owner's machine and are
# never committed (see data/academics/README.md), so a fresh clone doesn't have them.
LOCAL_ONLY = [
    "mygsb-catalog-2024-27.csv",
    "course-evaluations-2024-26.csv",
    "evaluation-comments-2024-26.csv",
    "elective-rounds-closed-2025-26.csv",
]


def require_local_files():
    missing = [n for n in LOCAL_ONLY if not (DATA / n).exists()]
    if missing:
        raise SystemExit(
            "Missing local-only data: " + ", ".join(missing) + ".\n"
            "These come from MyGSB with a SUNet login and are not in git. Collect them with the "
            "Academics data runbook, or ask the module owner. Stopping so the committed app data "
            "isn't rebuilt without ratings."
        )


def read(name):
    path = DATA / name
    if not path.exists():
        return []
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def slugify(code):
    return re.sub(r"[^a-z0-9]+", "-", code.lower()).strip("-")


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def term_key(term):
    """'Winter 2025-2026' -> sortable (2026, 1)."""
    m = re.match(r"(\w+) (\d{4})-(\d{4})", term or "")
    if not m:
        return (0, 0)
    q, y1, y2 = m.groups()
    order = {"Autumn": 0, "Winter": 1, "Spring": 2, "Summer": 3}.get(q, 0)
    return (int(y1), order)


PARTICIPATION = r"\bPart(?:i?c[a-z']*)?"


def parse_percent(text, word):
    m = re.search(word + r"\s*(\d+)%", text or "", re.I)
    return int(m.group(1)) if m else None


def comment_signals(comments):
    total = len(comments)
    out = []
    for sid, label, pos, neg in COMPILED:
        yes = no = 0
        for c in comments:
            text = c["comment"]
            if neg and neg.search(text):
                no += 1
            elif pos.search(text):
                yes += 1
        if yes or no:
            out.append({
                "id": sid, "label": label, "mentions": yes, "negations": no,
                "share": round((yes + no) / total, 3) if total else 0,
            })
    out.sort(key=lambda s: -(s["mentions"] + s["negations"]))
    return out


def exam_flag(exam, grading, kind):
    """True/False/None for a final exam or midterm, from the exam field and the grading weights.

    "No Exam" means no; "In-person Final" means yes; "to be determined" falls back
    to the grading breakdown ("Final 30% Midterm 30% ..."), ignoring final
    presentations, projects and papers.
    """
    e = exam.lower()
    if "no exam" in e:
        return False
    if kind in e:
        return True
    if kind == "final":
        in_grading = re.search(r"\bfinal\b(?!\s*(?:presentation|project|paper|pitch|deliverable|report))", grading, re.I)
    else:
        in_grading = re.search(r"\bmid[\s-]?term\b", grading, re.I)
    if in_grading:
        return True
    if e and "determined" not in e:
        return False  # a known exam format that doesn't include this kind
    return None


def official_properties(secs):
    """Course-level properties from the 2026-27 section attributes (the official baseline)."""
    if not secs:
        return None
    exams = Counter(s["exams"] for s in secs if s["exams"])
    projects = Counter(s["projects"] for s in secs if s["projects"])
    formats = Counter(s["format"] for s in secs if s["format"])
    grading = Counter(s["grading_breakdown"] for s in secs if s["grading_breakdown"])
    exam = exams.most_common(1)[0][0] if exams else ""
    proj = projects.most_common(1)[0][0] if projects else ""
    grade = grading.most_common(1)[0][0] if grading else ""
    return {
        "exam": exam or None,
        "final_exam": exam_flag(exam, grade, "final"),
        "midterm": exam_flag(exam, grade, "midterm"),
        "projects": proj or None,
        "group_project": None if not proj else ("group" in proj.lower()),
        "format": formats.most_common(1)[0][0] if formats else None,
        "grading_breakdown": grade or None,
        # The registrar spells it many ways: Participation, Participat'n, Partcipation,
        # Particpatn, Particip and plain Part.
        "participation_pct": parse_percent(grade, PARTICIPATION),
        "attendance_mandatory": any("mandatory" in s["attendance"].lower() for s in secs),
        "pass_fail": next((s["pass_fail"] for s in secs if s["pass_fail"]), None),
        "open_to": next((s["open_to"] for s in secs if s["open_to"]), None),
        "csi_certificate": any(s["csi_certificate"] for s in secs),
    }


def main():
    require_local_files()
    courses = {r["code"]: r for r in read("courses.csv")}
    sections = defaultdict(list)
    for s in read("sections.csv"):
        sections[s["course_code"]].append(s)
    catalog = defaultdict(list)
    for r in read("mygsb-catalog-2024-27.csv"):
        catalog[r["course_code"]].append(r)
    core_sheet = defaultdict(list)
    # core-sections.csv has a "Last Updated" line before the header
    path = DATA / "core-sections.csv"
    if path.exists():
        with open(path, encoding="utf-8", newline="") as f:
            next(f)
            for r in csv.DictReader(f):
                if r.get("Course"):
                    core_sheet[r["Course"].strip()].append(r)
    evals = defaultdict(list)
    for r in read("course-evaluations-2024-26.csv"):
        evals[r["course_code"]].append(r)
    comments = defaultdict(list)
    for r in read("evaluation-comments-2024-26.csv"):
        comments[r["course_code"]].append(r)
    rounds = defaultdict(list)
    for r in read("elective-rounds-closed-2025-26.csv"):
        rounds[r["course_code"]].append(r)

    codes = set(evals) | set(catalog) | {c for c, r in courses.items() if r["level"] == "mba"}
    (OUT / "courses").mkdir(parents=True, exist_ok=True)
    index = []
    for code in sorted(codes):
        base = courses.get(code, {})
        cat_rows = sorted(catalog.get(code, []), key=lambda r: r["academic_year"])
        latest_cat = cat_rows[-1] if cat_rows else {}
        sheet = core_sheet.get(code, [])
        title = base.get("title") or latest_cat.get("title") or (evals[code][0]["title"] if evals.get(code) else code)
        if code in AUTUMN_CORE:
            category = "Core"
            group, level = AUTUMN_CORE[code]
        elif latest_cat.get("category") in ("Core Requirements", "Distribution Requirements"):
            category = "Core" if latest_cat["category"] == "Core Requirements" else "Management Foundations"
            group = latest_cat.get("requirement_group") or None
            level = latest_cat.get("level") or None
        elif sheet:
            category = "Core" if "Analytic" in sheet[0].get("Course Type", "") or "Leadership" in sheet[0].get("Course Type", "") else "Management Foundations"
            group = sheet[0].get("Foundation Area", "").strip() or None
            level = None
        else:
            category, group, level = "Elective", None, None

        ev = sorted(evals.get(code, []), key=lambda r: term_key(r["term"]))
        ev_rows = [{
            "instructor": r["instructor"], "term": r["term"], "comments": int(r["comments"] or 0),
            "content": num(r["content_avg"]), "teaching": num(r["teaching_avg"]), "learning": num(r["learning_avg"]),
            "dist": {k: [num(r[f"{k}_pct_{n}"]) or 0 for n in range(1, 6)] for k in ("content", "teaching", "learning")},
        } for r in ev]
        cm = comments.get(code, [])
        secs_now = sections.get(code, [])
        terms_now = sorted({s["term"].split()[1] for s in secs_now if s["term"]}, key=lambda q: ["Autumn", "Winter", "Spring", "Summer"].index(q) if q in ["Autumn", "Winter", "Spring", "Summer"] else 9)
        instructors_now = sorted({i.strip() for s in secs_now for i in s["instructors"].split(";") if i.strip()})
        rnd = rounds.get(code, [])
        closed = [int(r["rounds_closed"]) for r in rnd if r["rounds_closed"].isdigit()]
        mba1 = sum(1 for r in rnd if not r["rounds_closed"].isdigit())
        bg = Counter(c["background_in_subject"] for c in cm if c["background_in_subject"])
        career = Counter(c["relation_to_career"] for c in cm if c["relation_to_career"])
        insight_path = INSIGHTS / f"{slugify(code)}.json"
        insights = json.loads(insight_path.read_text()) if insight_path.exists() else None
        syllabus_path = SYLLABI / f"{slugify(code)}.json"
        syllabus = json.loads(syllabus_path.read_text()) if syllabus_path.exists() else None

        overall = {
            "content": mean([e["content"] for e in ev_rows]),
            "teaching": mean([e["teaching"] for e in ev_rows]),
            "learning": mean([e["learning"] for e in ev_rows]),
        }
        units = base.get("units_max") or latest_cat.get("units") or None
        summary = {
            "code": code, "slug": slugify(code), "title": title,
            "subject": code.split()[0], "area": base.get("area") or None,
            "category": category, "group": group, "level": level,
            "units": int(units) if units and str(units).isdigit() else None,
            "offered_2026_27": terms_now, "instructors_2026_27": instructors_now,
            "rating": overall, "eval_terms": len(ev_rows), "comment_count": len(cm),
            "top_signals": [s["id"] for s in comment_signals(cm)[:4]] if cm else [],
            "official": official_properties(secs_now),
            "closed_round_best": min(closed) if closed else None,
            "fills_in_mba2_rounds": mba1 > 0,
            "has_insights": bool(insights),
            "has_syllabus": bool(syllabus),
            "ai_policy": syllabus["ai_policy"]["stance"] if syllabus else None,
            "syllabus_cold_calling": syllabus["cold_calling"]["status"] if syllabus else None,
        }
        index.append(summary)
        detail = {
            **summary,
            "description": base.get("description") or None,
            "grading_basis": base.get("grading") or None,
            "evaluations": ev_rows,
            "signals": comment_signals(cm) if cm else [],
            "respondent_background": dict(bg), "career_relevance": dict(career),
            "rounds": [{"round": r["registration_round"], "quarter": r["quarter"], "section": r["section"],
                        "instructor": r["primary_instructor"], "closed": r["rounds_closed"]} for r in rnd],
            "sections_2026_27": [{
                "term": s["term"], "section": s["section"], "instructors": s["instructors"], "days": s["days"],
                "time": f'{s["start_time"]}–{s["end_time"]}'.strip("–"), "location": s["location"],
                "enrolled": s["enrolled"], "capacity": s["capacity"], "status": s["enroll_status"],
            } for s in secs_now],
            "history": [{"year": r["academic_year"], "quarter": r["quarter"], "section": r["section"],
                         "instructors": r["instructors"], "rating": num(r["section_eval_rating"])} for r in cat_rows],
            "insights": insights,
            "syllabus": syllabus,
        }
        (OUT / "courses" / f"{summary['slug']}.json").write_text(json.dumps(detail, indent=1, ensure_ascii=False) + "\n")

    (OUT / "courses.json").write_text(json.dumps(index, ensure_ascii=False) + "\n")
    cats = Counter(c["category"] for c in index)
    print(f"{len(index)} courses ({dict(cats)}); {sum(1 for c in index if c['comment_count'])} with comments; "
          f"{sum(1 for c in index if c['has_insights'])} with LLM insights; "
          f"{sum(1 for c in index if c['has_syllabus'])} with syllabus facts", file=sys.stderr)


if __name__ == "__main__":
    main()
