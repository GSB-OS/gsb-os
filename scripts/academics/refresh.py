#!/usr/bin/env python3
"""Refresh the Academics data, one step at a time or all in order.

The full walkthrough is docs/modules/academics-data-runbook.md. This script
runs the steps that don't need a login and tells you when it's the owner's
turn in the browser.

Steps (run from the repo root):
  python3 scripts/academics/refresh.py status                 what's in data/academics now
  python3 scripts/academics/refresh.py fetch --year 2027-2028 public data (ExploreCourses, spreadsheets)
  python3 scripts/academics/refresh.py collect                which browser collectors to run, and where
  python3 scripts/academics/refresh.py carta-codes            the course list to paste into carta.js
  python3 scripts/academics/refresh.py import --from ~/Downloads [--dry-run] [--keep]
  python3 scripts/academics/refresh.py stale                  courses whose summaries are missing or out of date
  python3 scripts/academics/refresh.py summarize [--run]      Claude summaries (dry run unless --run)
  python3 scripts/academics/refresh.py build                  app JSON for the prototype
  python3 scripts/academics/refresh.py test                   unit tests
  python3 scripts/academics/refresh.py all --year 2027-2028 --from ~/Downloads [--run-claude]

Anything that calls Claude is a dry run unless you pass --run (or
--run-claude for `all`). Claude runs on your Claude subscription through
`claude -p`. No API key is used (see claude_cli.py).

How "out of date" is decided, without changing the summary files:
  - Comment summaries (data/academics/insights/<slug>.json) record how many
    comments and which terms they were made from in _meta. If the course now
    has a different count or set of terms, the summary is out of date.
  - Syllabus facts (data/academics/syllabi/<slug>.json) record the source
    link, term and page count in _meta. If the course's most recent syllabus
    in raw/syllabi-2025-27.json is a different one, they're out of date.
Out-of-date courses are redone with --only <codes> --force. New ones need no --force.
"""

import argparse
import csv
import json
import shutil
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = ROOT / "data" / "academics"
PY = sys.executable

sys.path.insert(0, str(HERE))
from summarize_syllabi import latest_by_course, slugify  # noqa: E402  (pure functions, no Claude call)

COLLECTORS = [
    # (file, page to open, what it saves, when)
    ("mygsb-catalog.js", "MyGSB > Course Research (mygsb.stanford.edu/group/course-research/course-listing)",
     "mygsb-catalog.csv", "each quarter, once the next quarter's sections are listed. Set YEARS."),
    ("mygsb-evaluations.js", "MyGSB > Course Research",
     "mygsb-course-evaluations.csv, mygsb-evaluation-comments.csv",
     "each quarter, after the last quarter's evaluations are released. Set LISTING_YEARS, and ONLY_TERMS to the new term."),
    ("mygsb-syllabi.js", "MyGSB > Course Research", "syllabi.json",
     "each quarter, before bidding opens. Set YEARS."),
    ("mygsb-elective-rounds.js", "any MyGSB page", "mygsb-elective-rounds.csv",
     "once a year, after MyGSB posts the year's Historical Elective Registration Results. Set EXPECT_YEAR."),
    ("mygsb-ats-guide.js", "any MyGSB page", "mygsb-ats-guide-<year>.csv",
     "once a year, when MyGSB posts a new ATS guide. Set DOC_PATH and YEAR."),
    ("carta.js", "carta-beta.stanford.edu (any page)",
     "carta-ats-summary.csv, carta-ats-ratings-by-term.csv, carta-ats-reviews.csv",
     "once a year, after the ATS guide. Paste the list from `refresh.py carta-codes` into CODES."),
]


def run(cmd):
    """Run one step and return its exit code. The step prints its own errors."""
    print("$ " + " ".join(str(c) for c in cmd), flush=True)
    return subprocess.run([str(c) for c in cmd], cwd=ROOT).returncode


def read(name):
    path = DATA / name
    if not path.exists():
        return []
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def ask(question, assume_yes=False):
    if assume_yes:
        print(question + " yes (--yes)")
        return True
    return input(question + " [y/N] ").strip().lower() in ("y", "yes")


# ---------- what needs a (new) summary ----------

def comment_summary_status(data=DATA):
    """{course code: 'new' | 'changed'} for courses whose comment summary is missing or out of date."""
    comments = defaultdict(list)
    path = data / "evaluation-comments-2024-26.csv"
    if path.exists():
        with open(path, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                comments[r["course_code"]].append(r)
    out = {}
    for code, rows in comments.items():
        p = data / "insights" / f"{slugify(code)}.json"
        if not p.exists():
            out[code] = "new"
            continue
        try:
            meta = json.loads(p.read_text()).get("_meta", {})
        except json.JSONDecodeError:
            out[code] = "changed"
            continue
        if meta.get("sample"):
            out[code] = "new"
        elif meta.get("comments") != len(rows) or meta.get("terms") != sorted({r["term"] for r in rows}):
            out[code] = "changed"
    return out


def syllabus_summary_status(data=DATA):
    """{course code: 'new' | 'changed'} for courses whose syllabus facts are missing or out of date."""
    raw = data / "raw" / "syllabi-2025-27.json"
    if not raw.exists():
        return {}
    out = {}
    for code, (syl, sec) in latest_by_course(json.loads(raw.read_text(encoding="utf-8"))).items():
        p = data / "syllabi" / f"{slugify(code)}.json"
        if not p.exists():
            out[code] = "new"
            continue
        meta = json.loads(p.read_text()).get("_meta", {})
        same = (meta.get("source") == syl["url"].replace("https://mygsb.stanford.edu", "MyGSB ")
                and meta.get("term") == f"{sec['quarter']} {sec['year']}" and meta.get("pages") == syl["pages"])
        if not same:
            out[code] = "changed"
    return out


# ---------- steps ----------

def cmd_status(_args):
    print(f"data/academics ({DATA.relative_to(ROOT)})")
    meta = DATA / "meta.json"
    if meta.exists():
        m = json.loads(meta.read_text())
        print(f"  public data: {m['academic_year']}, fetched {m['fetched_at']}")
    ev = read("course-evaluations-2024-26.csv")
    print(f"  evaluations: {len(ev)} instructor-terms, terms: {', '.join(sorted({r['term'] for r in ev}))}")
    print(f"  comments: {len(read('evaluation-comments-2024-26.csv'))}")
    cat = read("mygsb-catalog-2024-27.csv")
    print(f"  MyGSB catalog: {len(cat)} sections, years: {dict(sorted(Counter(r['academic_year'] for r in cat).items()))}")
    rounds = read("elective-rounds-closed-2025-26.csv")
    print(f"  elective rounds: {len(rounds)} sections, {sorted({r['registration_round'] for r in rounds})}")
    print(f"  ATS guides: {sorted(p.name for p in DATA.glob('ats-courses-*.csv'))}")
    print(f"  Carta: {len(read('ats-carta.csv'))} courses, {len(read('ats-carta-reviews.csv'))} reviews")
    raw = DATA / "raw" / "syllabi-2025-27.json"
    print(f"  raw syllabi (local only): {len(json.loads(raw.read_text())) if raw.exists() else 'missing'}")
    cs, ss = comment_summary_status(), syllabus_summary_status()
    print(f"  comment summaries: {len(list((DATA / 'insights').glob('*.json')))} files, "
          f"{sum(v == 'new' for v in cs.values())} new, {sum(v == 'changed' for v in cs.values())} out of date")
    print(f"  syllabus facts: {len(list((DATA / 'syllabi').glob('*.json')))} files, "
          f"{sum(v == 'new' for v in ss.values())} new, {sum(v == 'changed' for v in ss.values())} out of date")


def cmd_fetch(args):
    return run([PY, HERE / "fetch_public_data.py", "--year", args.year])


def cmd_collect(_args):
    print("Owner's turn. These run in the browser, signed in with SUNet (see the runbook).")
    print("Open the page, paste the file from scripts/academics/browser/ into the devtools console")
    print("(or have the agent send it with its javascript tool), wait for the panel to say Done,")
    print("then click every save button. Files land in ~/Downloads.\n")
    for f, page, saves, when in COLLECTORS:
        print(f"  {f}\n    open: {page}\n    saves: {saves}\n    when: {when}\n")
    print("Then: python3 scripts/academics/refresh.py import --from ~/Downloads")


def cmd_carta_codes(args):
    files = [Path(args.ats_file)] if args.ats_file else sorted(DATA.glob("ats-courses-*.csv"))
    codes = []
    for f in files:
        with open(f, encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                codes.append(f"{r['subject']} {r['number']}")
    codes = list(dict.fromkeys(codes))
    print(f"// {len(codes)} courses from {', '.join(p.name for p in files)}", file=sys.stderr)
    print("const CODES = " + json.dumps(codes) + ";")


def cmd_import(args):
    cmd = [PY, HERE / "import_browser_exports.py", "--from", args.from_dir]
    if args.dry_run:
        cmd.append("--dry-run")
    if args.keep:
        cmd.append("--keep")
    return run(cmd)


def cmd_stale(_args):
    for label, status in (("Comment summaries", comment_summary_status()),
                          ("Syllabus facts", syllabus_summary_status())):
        new = sorted(c for c, v in status.items() if v == "new")
        changed = sorted(c for c, v in status.items() if v == "changed")
        print(f"{label}: {len(new)} new, {len(changed)} out of date")
        if new:
            print("  new: " + ", ".join(new))
        if changed:
            print("  out of date: " + ", ".join(changed))


def summarize_plan():
    plan = []
    for script, status in (("summarize_comments.py", comment_summary_status()),
                           ("summarize_syllabi.py", syllabus_summary_status())):
        new = sorted(c for c, v in status.items() if v == "new")
        changed = sorted(c for c, v in status.items() if v == "changed")
        if new:
            plan.append([PY, HERE / script, "--only", *new])
        if changed:
            plan.append([PY, HERE / script, "--only", *changed, "--force"])
    return plan


def cmd_summarize(args):
    plan = summarize_plan()
    if not plan:
        print("Every summary is up to date. Nothing to send to Claude.")
        return 0
    for cmd in plan:
        cmd += ["--jobs", str(args.jobs)]
    if not args.run:
        print("Dry run. These would call Claude on your subscription (one request per course):")
        for cmd in plan:
            print("  " + " ".join(f'"{c}"' if " " in str(c) else str(c) for c in cmd))
        print("Check `claude auth status` shows your Claude account, then re-run with --run.")
        return 0
    for cmd in plan:
        if run(cmd):
            print("A summarizer stopped (usage limit or sign-in). Re-run later; finished courses are kept.")
            return 1
    return 0


def cmd_build(_args):
    return run([PY, HERE / "build_app_data.py"])


def cmd_test(_args):
    code = run([PY, "-m", "unittest", "discover", "-s", HERE / "tests"])
    proto = ROOT / "prototype"
    if (proto / "node_modules").exists() and shutil.which("npm"):
        print("$ (cd prototype && npm test)")
        code |= subprocess.run(["npm", "test"], cwd=proto).returncode
    else:
        print("Skipping the prototype tests (run `npm install` in prototype/ first).")
    return code


def cmd_all(args):
    print("== 1. Public data")
    if args.year and ask(f"Fetch ExploreCourses and the public spreadsheets for {args.year}? "
                         "This replaces courses.csv, sections.csv and friends for the new year.", args.yes):
        cmd_fetch(args)
    print("\n== 2. Browser collectors (owner signed in)")
    cmd_collect(args)
    if not args.yes:
        input("Press Enter when the files are saved in " + str(args.from_dir) + " ...")
    print("\n== 3. Import")
    if run([PY, HERE / "import_browser_exports.py", "--from", args.from_dir, "--dry-run"]):
        print("Fix the import problem above, then run `refresh.py import` and continue from step 4.")
        return 1
    if ask("Apply these changes to data/academics?", args.yes):
        run([PY, HERE / "import_browser_exports.py", "--from", args.from_dir, *(["--keep"] if args.keep else [])])
    print("\n== 4. Claude summaries")
    cmd_summarize(argparse.Namespace(run=args.run_claude, jobs=args.jobs))
    print("\n== 5. Build app data")
    cmd_build(args)
    print("\n== 6. Tests")
    code = cmd_test(args)
    print("\nNext: check `git status` and `git diff --stat`. Never add data/academics/raw/ or the downloaded "
          "exports. The import deleted the exports from Downloads unless you passed --keep.")
    return code


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0],
                                 formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    sub = ap.add_subparsers(dest="step", required=True)
    sub.add_parser("status").set_defaults(fn=cmd_status)
    p = sub.add_parser("fetch")
    p.add_argument("--year", required=True, help="academic year, e.g. 2027-2028")
    p.set_defaults(fn=cmd_fetch)
    sub.add_parser("collect").set_defaults(fn=cmd_collect)
    p = sub.add_parser("carta-codes")
    p.add_argument("--ats-file", help="one ATS guide CSV (default: every data/academics/ats-courses-*.csv)")
    p.set_defaults(fn=cmd_carta_codes)
    p = sub.add_parser("import")
    p.add_argument("--from", dest="from_dir", default=str(Path.home() / "Downloads"))
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--keep", action="store_true", help="keep the export files after importing them")
    p.set_defaults(fn=cmd_import)
    sub.add_parser("stale").set_defaults(fn=cmd_stale)
    p = sub.add_parser("summarize")
    p.add_argument("--run", action="store_true", help="actually call Claude (default: dry run)")
    p.add_argument("--jobs", type=int, default=2)
    p.set_defaults(fn=cmd_summarize)
    sub.add_parser("build").set_defaults(fn=cmd_build)
    sub.add_parser("test").set_defaults(fn=cmd_test)
    p = sub.add_parser("all")
    p.add_argument("--year", help="fetch public data for this academic year first, e.g. 2027-2028")
    p.add_argument("--from", dest="from_dir", default=str(Path.home() / "Downloads"))
    p.add_argument("--run-claude", action="store_true", help="call Claude for new and out-of-date summaries")
    p.add_argument("--jobs", type=int, default=2)
    p.add_argument("--yes", action="store_true", help="don't stop for questions")
    p.add_argument("--keep", action="store_true", help="keep the export files after importing them")
    p.set_defaults(fn=cmd_all)
    args = ap.parse_args()
    sys.exit(args.fn(args) or 0)


if __name__ == "__main__":
    main()
