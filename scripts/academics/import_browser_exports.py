#!/usr/bin/env python3
"""Merge the files saved by the browser collectors into data/academics/.

The collectors in scripts/academics/browser/ run in the owner's signed-in
browser and end with save buttons. This script takes those saved files and
merges them into the CSVs the app is built from, so a new term lands on top of
the rows already there. Running it twice with the same files changes nothing.

Each file is recognized by its header (or, for syllabus text, by its shape),
so the name doesn't matter. Which file goes where, and the key rows are
matched on:

  export (save button)            target in data/academics/          key
  mygsb-course-evaluations.csv    course-evaluations-2024-26.csv     course + instructor + term
  mygsb-evaluation-comments.csv   evaluation-comments-2024-26.csv    every field except instructors
  mygsb-catalog.csv               mygsb-catalog-2024-27.csv          year + quarter + course + section
  mygsb-elective-rounds.csv       elective-rounds-closed-2025-26.csv round + quarter + course + section
  mygsb-ats-guide-<year>.csv      ats-courses-<year>.csv             the whole guide year
  carta-ats-summary.csv           ats-carta.csv                      course
  carta-ats-ratings-by-term.csv   ats-carta-ratings-by-term.csv      course (all its rows together)
  carta-ats-reviews.csv           ats-carta-reviews.csv              course (all its rows together)
  syllabi.json                    raw/syllabi-2025-27.json (local)   syllabus URL

Rules, the same ones used to build today's files:
  - Evaluations: one row per course + instructor + term. When the same one
    comes in twice, the copy with more comments wins (a tie keeps the row
    already there). Sorted by course, term, instructor.
  - Comments: a comment shared by co-taught sections is one row with every
    instructor listed ("A; B"). The match uses every other field, so the same
    text from two different respondents stays two rows. Comment IDs and like
    counts are dropped if a file has them. Text is trimmed. Sorted by course
    and term, new rows after the old ones within a term.
  - Catalog and elective rounds: a newer row replaces the old one with the
    same key. The catalog is sorted by its key. Rounds keep their order and new
    rows go at the end.
  - Carta: Carta returns a course's full history every time, so a course's
    ratings and reviews are replaced as a block. Repeated rows inside a
    course are real (two sections, or two students who wrote "Great class")
    and are kept. Reviews have whitespace collapsed and empty ones dropped.
    In the summary, repeated instructor names are collapsed and a staff list
    longer than 6 names is cut to the first two plus "and course staff".
  - Syllabi: matched by URL. A newer copy replaces the text and page count,
    and its sections are added to the ones already listed.

Following the data rules in CLAUDE.md, files with columns that look like
grades, GPA, bids, emails, phone numbers or addresses are refused. Raw syllabus text only ever
goes to data/academics/raw/, which git ignores.

The collectors put an apostrophe in front of any CSV cell that starts with =,
+, -, @, a tab or a carriage return, so a spreadsheet can't run it as a
formula. This script takes that apostrophe off again, so the stored data is
exactly what the collector read.

After a successful import the export files are deleted, because they hold
login-only data. Pass --keep to keep them. Files inside the repo (test
fixtures, for example) are never deleted.

Standard library only. Usage:
  python3 scripts/academics/import_browser_exports.py ~/Downloads/mygsb-catalog.csv ...
  python3 scripts/academics/import_browser_exports.py --from ~/Downloads          # every export found there
  python3 scripts/academics/import_browser_exports.py --from ~/Downloads --dry-run
  python3 scripts/academics/import_browser_exports.py --from ~/Downloads --keep   # don't delete the exports
"""

import argparse
import csv
import io
import json
import os
import re
import sys
from collections import Counter, OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"

PCT = [f"{k}_pct_{n}" for k in ("content", "teaching", "learning") for n in range(1, 6)]
EV_HEADER = ["course_code", "title", "instructor", "term", "comments",
             "content_avg", "teaching_avg", "learning_avg", *PCT]
CM_HEADER = ["course_code", "term", "instructors", "content_rating", "teaching_rating", "learning_rating",
             "background_in_subject", "relation_to_career", "submitted_month", "comment"]
CAT_HEADER = ["academic_year", "quarter", "category", "requirement_group", "level", "course_code", "title",
              "units", "program_type", "section", "instructors", "days_time", "start_date", "end_date",
              "compressed", "section_eval_rating"]
ROUNDS_HEADER = ["registration_round", "quarter", "course_code", "section", "title",
                 "primary_instructor", "rounds_closed"]
ATS_HEADER = ["quarters", "subject", "number", "title", "units", "gsb_students"]
CARTA_SUMMARY_HEADER = ["course_code", "avg_hours_per_week", "avg_rating_all_terms", "num_ratings_all_terms",
                        "latest_rated_term", "latest_term_rating", "latest_term_instructors"]
CARTA_RATINGS_HEADER = ["course_code", "term", "instructor", "avg_rating", "num_ratings"]
CARTA_REVIEWS_HEADER = ["course_code", "term", "review"]

# Fields MyGSB sends with each comment that we never keep.
DROPPED_COLUMNS = {"cn_evaluation_id", "numberOfPeopleLiked", "number_of_people_liked", "liked", "likes"}
# Column name words that mean the file holds data we must not store (CLAUDE.md rule 1).
FORBIDDEN_WORDS = {"grade", "grades", "gpa", "transcript", "bid", "bids", "email", "emails",
                   "phone", "address", "sunet", "suid"}
STAFF_LIST_MAX = 6

SYLLABI_RAW = DATA / "raw" / "syllabi-2025-27.json"
SYLLABUS_KEYS = {"url", "sections", "pages", "text"}
SECTION_KEYS = {"code", "year", "quarter", "section", "instructors"}


class ImportErrorForUser(Exception):
    """A problem the person running the import can fix (wrong file, bad column)."""


# ---------- reading and writing ----------

# The apostrophe the collectors add in front of a cell that a spreadsheet would
# read as a formula. A cell that really started with apostrophes before one of
# these characters got one more, so removing exactly one gives the original back.
FORMULA_GUARD = re.compile(r"^'(?='*[=+\-@\t\r])")


def unguard(value):
    """Undo the collectors' formula guard on one CSV cell."""
    return FORMULA_GUARD.sub("", value, count=1)


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        return list(reader.fieldnames or []), list(reader)


def csv_text(header, rows):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=header, lineterminator="\n", extrasaction="ignore")
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue()


def write_atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


# ---------- recognizing a file ----------

def check_columns(path, header):
    for col in header:
        words = set(re.split(r"[^a-z]+", col.lower()))
        bad = words & FORBIDDEN_WORDS
        if bad:
            raise ImportErrorForUser(
                f"{path.name}: column '{col}' looks like {', '.join(sorted(bad))} data, which we never store "
                "(CLAUDE.md rule 1). Remove that column from the collector and export again.")


KINDS = [
    # (kind, expected header). Order matters only for the error message.
    ("evaluations", EV_HEADER),
    ("comments", CM_HEADER),
    ("catalog", CAT_HEADER),
    ("rounds", ROUNDS_HEADER),
    ("ats_guide", ATS_HEADER),
    ("carta_summary", CARTA_SUMMARY_HEADER),
    ("carta_ratings", CARTA_RATINGS_HEADER),
    ("carta_reviews", CARTA_REVIEWS_HEADER),
]


def detect(path):
    """Return (kind, rows) for a CSV export, or ('syllabi', entries) for syllabus JSON."""
    if path.suffix.lower() == ".json":
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            raise ImportErrorForUser(f"{path.name}: not valid JSON ({e}). Save it again from the collector.")
        if not isinstance(data, list) or any(not isinstance(x, dict) or set(x) != SYLLABUS_KEYS for x in data):
            raise ImportErrorForUser(f"{path.name}: expected the syllabus list from mygsb-syllabi.js "
                                     "(objects with url, sections, pages, text).")
        return "syllabi", data
    header, rows = read_csv(path)
    check_columns(path, header)
    kept = [h for h in header if h not in DROPPED_COLUMNS]
    for kind, expected in KINDS:
        if kept == expected:
            return kind, [{k: unguard(r.get(k) or "") for k in expected} for r in rows]
    raise ImportErrorForUser(
        f"{path.name}: unknown columns {header[:6]}... Expected one of the collector exports "
        "(see the table at the top of this script).")


# ---------- merge rules ----------

def ev_key(r):
    return (r["course_code"], r["instructor"], r["term"])


def merge_evaluations(existing, incoming):
    def comments(r):
        try:
            return float(r["comments"] or 0)
        except ValueError:
            return 0.0
    best = OrderedDict()
    for r in incoming:  # within one export: the copy with the most comments
        k = ev_key(r)
        if k not in best or comments(r) > comments(best[k]):
            best[k] = r
    out = {ev_key(r): r for r in existing}
    for k, r in best.items():
        if k not in out or comments(r) > comments(out[k]):
            out[k] = r
    return sorted(out.values(), key=lambda r: (r["course_code"], r["term"], r["instructor"]))


CM_KEY_FIELDS = [h for h in CM_HEADER if h != "instructors"]


def split_names(s):
    return [x.strip() for x in (s or "").split(";") if x.strip()]


def merge_comments(existing, incoming):
    out = OrderedDict()
    for r in existing + incoming:
        r = dict(r, comment=(r["comment"] or "").strip())
        k = tuple(r[f] for f in CM_KEY_FIELDS)
        if k in out:
            names = split_names(out[k]["instructors"])
            for n in split_names(r["instructors"]):
                if n not in names:
                    names.append(n)
            out[k] = dict(out[k], instructors="; ".join(names))
        else:
            out[k] = r
    return sorted(out.values(), key=lambda r: (r["course_code"], r["term"]))  # stable: old rows first


def merge_by_key(existing, incoming, key, sort=False):
    out = OrderedDict((key(r), r) for r in existing)
    for r in incoming:
        out[key(r)] = r  # replaces in place, or appends
    rows = list(out.values())
    return sorted(rows, key=key) if sort else rows


def merge_groups(existing, incoming, group):
    """Replace each incoming group (a course's full Carta history) as a block.

    A group whose rows didn't change keeps its rows where they are. A changed
    group is written where its first old row was. A new group goes before the
    first row with a larger key, so a sorted file stays sorted.
    """
    inc = OrderedDict()
    for r in incoming:
        inc.setdefault(group(r), []).append(r)
    old = {}
    for r in existing:
        old.setdefault(group(r), []).append(r)

    def same(a, b):
        return Counter(tuple(r.values()) for r in a) == Counter(tuple(r.values()) for r in b)

    unchanged = {g for g in inc if g in old and same(inc[g], old[g])}
    out, written = [], set()
    for r in existing:
        g = group(r)
        if g not in inc or g in unchanged:
            out.append(r)
        elif g not in written:
            out.extend(inc[g])
            written.add(g)
    new = sorted(g for g in inc if g not in old)
    if not new:
        return out
    merged, i = [], 0
    for r in out:
        while i < len(new) and new[i] < group(r):
            merged.extend(inc[new[i]])
            i += 1
        merged.append(r)
    for g in new[i:]:
        merged.extend(inc[g])
    return merged


def clean_staff(names):
    """Collapse repeated names and shorten very long staff lists."""
    unique = list(dict.fromkeys(split_names(names)))
    if len(unique) > STAFF_LIST_MAX:
        unique = unique[:2] + ["and course staff"]
    return "; ".join(unique)


def clean_carta_summary(rows):
    return [dict(r, latest_term_instructors=clean_staff(r["latest_term_instructors"])) for r in rows]


def clean_reviews(rows):
    out = []
    for r in rows:
        text = " ".join((r["review"] or "").split())
        if text:
            out.append(dict(r, review=text))
    return out


def merge_syllabi(existing, incoming):
    out = OrderedDict((s["url"], s) for s in existing)
    for s in incoming:
        bad = [x for x in s["sections"] if not isinstance(x, dict) or set(x) != SECTION_KEYS]
        if bad:
            raise ImportErrorForUser(f"syllabus {s['url']}: unexpected section fields {bad[:1]}")
        if s["url"] in out:
            old = out[s["url"]]
            sections = list(old["sections"])
            for x in s["sections"]:
                if x not in sections:
                    sections.append(x)
            text = s["text"] if s["text"].strip() else old["text"]
            pages = s["pages"] if s["text"].strip() else old["pages"]
            out[s["url"]] = {"url": s["url"], "sections": sections, "pages": pages, "text": text}
        else:
            out[s["url"]] = s
    return list(out.values())


# ---------- targets ----------

TARGETS = {
    # kind: (target file name, header, merge function)
    "evaluations": ("course-evaluations-2024-26.csv", EV_HEADER, merge_evaluations),
    "comments": ("evaluation-comments-2024-26.csv", CM_HEADER, merge_comments),
    "catalog": ("mygsb-catalog-2024-27.csv", CAT_HEADER,
                lambda old, new: merge_by_key(old, new, lambda r: (r["academic_year"], r["quarter"],
                                                                    r["course_code"], r["section"]), sort=True)),
    "rounds": ("elective-rounds-closed-2025-26.csv", ROUNDS_HEADER,
               lambda old, new: merge_by_key(old, new, lambda r: (r["registration_round"], r["quarter"],
                                                                   r["course_code"], r["section"]))),
    "carta_summary": ("ats-carta.csv", CARTA_SUMMARY_HEADER,
                      lambda old, new: merge_by_key(old, clean_carta_summary(new),
                                                    lambda r: r["course_code"], sort=True)),
    "carta_ratings": ("ats-carta-ratings-by-term.csv", CARTA_RATINGS_HEADER,
                      lambda old, new: merge_groups(old, new, lambda r: r["course_code"])),
    "carta_reviews": ("ats-carta-reviews.csv", CARTA_REVIEWS_HEADER,
                      lambda old, new: merge_groups(old, clean_reviews(new), lambda r: r["course_code"])),
    # The ATS guide is one file per guide year, replaced whole.
    "ats_guide": (None, ATS_HEADER, lambda old, new: new),
}


def ats_target(path, year):
    year = year or (re.search(r"(\d{4}-\d{2})(?!\d)", path.name) or [None, None])[1]
    if not year:
        raise ImportErrorForUser(f"{path.name}: can't tell which year this ATS guide covers. "
                                 "Name it mygsb-ats-guide-2025-26.csv or pass --ats-year 2025-26.")
    return f"ats-courses-{year}.csv"


def import_files(paths, data_dir=DATA, dry_run=False, ats_year=None, log=print):
    """Merge each file into data_dir. Returns {target name: (rows before, rows after, changed)}."""
    data_dir = Path(data_dir)
    pending = OrderedDict()  # target path -> [header or None for JSON, rows before, rows now]
    for path in paths:
        path = Path(path)
        kind, rows = detect(path)
        if kind == "syllabi":
            target = data_dir / "raw" / SYLLABI_RAW.name
            if target not in pending:
                old = json.loads(target.read_text(encoding="utf-8")) if target.exists() else []
                pending[target] = [None, old, old]
            pending[target][2] = merge_syllabi(pending[target][2], rows)
            log(f"{path.name}: {len(rows)} syllabi -> raw/{target.name} (stays on this machine, gitignored)")
            continue
        name, header, merge = TARGETS[kind]
        if kind == "ats_guide":
            name = ats_target(path, ats_year)
        target = data_dir / name
        if target not in pending:
            old = []
            if target.exists():
                old_header, old = read_csv(target)
                if old_header != header:
                    raise ImportErrorForUser(f"{name} has columns {old_header[:4]}..., expected {header[:4]}... "
                                             "Fix the target file before importing.")
            pending[target] = [header, old, old]
        pending[target][2] = merge(pending[target][2], rows)
        log(f"{path.name}: {len(rows)} rows -> {name}")

    report = OrderedDict()
    for target, (header, before, after) in pending.items():
        if header is None:  # syllabus JSON is compared as data
            changed = before != after
            if changed and not dry_run:
                write_atomic(target, json.dumps(after, ensure_ascii=False, separators=(",", ":")))
            report[f"raw/{target.name}"] = (len(before), len(after), changed)
            continue
        text = csv_text(header, after)
        changed = (target.read_text(encoding="utf-8") if target.exists() else None) != text
        if changed and not dry_run:
            write_atomic(target, text)
        report[target.name] = (len(before), len(after), changed)
    return report


EXPORT_PATTERNS = ["mygsb-*.csv", "carta-ats-*.csv", "syllabi*.json"]


def remove_exports(paths, repo=ROOT):
    """Delete the imported export files. Returns (removed, kept): files inside the repo are kept."""
    removed, kept = [], []
    repo = Path(repo).resolve()
    for f in paths:
        f = Path(f).expanduser().resolve()
        if f.is_relative_to(repo):
            kept.append(f)
            continue
        f.unlink(missing_ok=True)
        removed.append(f)
    return removed, kept


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0],
                                 formatter_class=argparse.RawDescriptionHelpFormatter,
                                 epilog="See docs/modules/academics-data-runbook.md for the whole refresh.")
    ap.add_argument("files", nargs="*", type=Path, help="files saved by the browser collectors")
    ap.add_argument("--from", dest="from_dir", type=Path,
                    help="import every collector export in this folder (e.g. ~/Downloads)")
    ap.add_argument("--data", type=Path, default=DATA, help="data folder (default data/academics)")
    ap.add_argument("--dry-run", action="store_true", help="show what would change, write nothing")
    ap.add_argument("--ats-year", help="year an ATS guide covers, e.g. 2025-26, if the file name doesn't say")
    ap.add_argument("--keep", action="store_true",
                    help="keep the export files (by default they're deleted after a successful import, "
                         "because they hold login-only data)")
    # Deleting is the default now. The old flag still works so older commands don't break.
    ap.add_argument("--remove-imported", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    files = list(args.files)
    if args.from_dir:
        for pattern in EXPORT_PATTERNS:
            files += sorted(args.from_dir.expanduser().glob(pattern))
    if not files:
        where = f"No collector exports found in {args.from_dir}." if args.from_dir else "No files given."
        sys.exit(f"{where} Pass the saved files, or --from the folder they were saved to.")
    try:
        report = import_files(files, args.data, dry_run=args.dry_run, ats_year=args.ats_year)
    except ImportErrorForUser as e:
        sys.exit(f"Nothing was written. {e}")
    for name, (before, after, changed) in report.items():
        state = ("would change" if args.dry_run else "updated") if changed else "unchanged"
        print(f"  {name}: {before} -> {after} rows, {state}")
    if not args.keep and not args.dry_run:
        removed, kept = remove_exports(files)
        print(f"Deleted {len(removed)} export {'file' if len(removed) == 1 else 'files'}. Pass --keep to keep them.")
        for f in kept:
            print(f"  kept {f} (it's inside the repo)")
    if any(c for _, _, c in report.values()) and not args.dry_run:
        print("Next: python3 scripts/academics/refresh.py stale, then build_app_data.py.")


if __name__ == "__main__":
    main()
