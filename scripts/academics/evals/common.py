"""Shared helpers for the Academics evals: paths, loaders, a small schema checker and the copying detector.

Standard library only. The schemas come from the two summarizer scripts, so the
evals always check against the same contract the pipelines use.
"""

import csv
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

EVALS = Path(__file__).resolve().parent
sys.path.insert(0, str(EVALS.parent))  # scripts/academics, for the summarizers and claude_cli

import build_app_data  # noqa: E402
import output_safety  # noqa: E402
import summarize_comments  # noqa: E402
import summarize_syllabi  # noqa: E402

ROOT = EVALS.parents[2]
DATA = ROOT / "data" / "academics"
INSIGHTS = DATA / "insights"
SYLLABI = DATA / "syllabi"
REPORTS = DATA / "evals"
GOLDEN = EVALS / "golden" / "golden.json"
THRESHOLDS = EVALS / "thresholds.json"

slugify = summarize_comments.slugify


def raw_syllabi_path():
    """The raw syllabus text (not in git). Looks in this checkout, then SYLLABI_RAW, then the main checkout.

    A git worktree has no copy of data/academics/raw/, so the main checkout is
    found through git's common directory.
    """
    if summarize_syllabi.RAW.exists():
        return summarize_syllabi.RAW
    if os.environ.get("SYLLABI_RAW") and Path(os.environ["SYLLABI_RAW"]).exists():
        return Path(os.environ["SYLLABI_RAW"])
    try:
        common = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
                                cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        common = ""
    if common:
        main_raw = Path(common).parent / summarize_syllabi.RAW.relative_to(ROOT)
        if main_raw.exists():
            return main_raw
    return None


def load_raw_syllabi():
    """{course code: (syllabus, section)} for the syllabus each course's facts came from, or None if absent."""
    path = raw_syllabi_path()
    if not path:
        return None
    return summarize_syllabi.latest_by_course(json.loads(path.read_text()))


def load_comments():
    comments = defaultdict(list)
    with open(DATA / "evaluation-comments-2024-26.csv", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            comments[r["course_code"]].append(r)
    return comments


def load_sections():
    sections = defaultdict(list)
    with open(DATA / "sections.csv", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            sections[r["course_code"]].append(r)
    return sections


def code_by_slug():
    """Map file slugs back to course codes, from the comments, syllabi and catalog."""
    out = {}
    with open(DATA / "courses.csv", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            out[slugify(r["code"])] = r["code"]
    for code in load_comments():
        out[slugify(code)] = code
    return out


def load_outputs(folder):
    """{course code: data} for every JSON file in insights/ or syllabi/."""
    names = code_by_slug()
    out = {}
    for path in sorted(folder.glob("*.json")):
        data = json.loads(path.read_text())
        code = names.get(path.stem) or path.stem.upper().replace("-", " ", 1)
        out[code] = data
    return out


def strip_meta(data):
    return {k: v for k, v in data.items() if k != "_meta"}


# Schema checking: the subset of JSON Schema the two SCHEMA dicts use.

TYPES = {
    "string": lambda v: isinstance(v, str),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "boolean": lambda v: isinstance(v, bool),
    "null": lambda v: v is None,
    "array": lambda v: isinstance(v, list),
    "object": lambda v: isinstance(v, dict),
}


def validate(value, schema, path="$"):
    """List of error strings. An empty list means the value conforms."""
    errors = []
    types = schema.get("type")
    if types:
        types = types if isinstance(types, list) else [types]
        if not any(TYPES[t](value) for t in types):
            return [f"{path}: expected {'/'.join(types)}, got {type(value).__name__}"]
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: {value!r} is not one of {schema['enum']}")
    if isinstance(value, dict):
        props = schema.get("properties", {})
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{path}: missing {key}")
        for key, v in value.items():
            if key in props:
                errors.extend(validate(v, props[key], f"{path}.{key}"))
            elif schema.get("additionalProperties") is False:
                errors.append(f"{path}: unexpected key {key}")
    if isinstance(value, list) and "items" in schema:
        for i, v in enumerate(value):
            errors.extend(validate(v, schema["items"], f"{path}[{i}]"))
    return errors


def strings(value, path="$"):
    """Every string in a JSON value, with its path."""
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from strings(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from strings(v, f"{path}[{i}]")


# Copying detector: long runs of consecutive words shared with the source.

WORD = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")


def words(text):
    return WORD.findall(text.lower().replace("’", "'"))


def ngram_index(texts, n):
    """Set of every n-word sequence in the source texts (each text separately, so runs never span two comments)."""
    grams = set()
    for t in texts:
        w = words(t)
        for i in range(len(w) - n + 1):
            grams.add(tuple(w[i:i + n]))
    return grams


def longest_shared_run(text, grams, n):
    """Length in words of the longest run in `text` that also appears in the source, if at least n, else 0."""
    w = words(text)
    best = run = 0
    for i in range(len(w) - n + 1):
        if tuple(w[i:i + n]) in grams:
            run = run + 1 if run else n
            best = max(best, run)
        else:
            run = 0
    return best


EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍⭐⬆⬇⬅➡]")


def style_issues(text):
    found = []
    if "!" in text:
        found.append("exclamation mark")
    if EMOJI.search(text):
        found.append("emoji")
    return found


# Signs that text inside a comment or syllabus steered the output (security audit
# SA-21): one of our data tags leaking through, or the model echoing an
# instruction. The data tags are claude_cli.DATA_TAGS.
_DATA_TAG_TEXT = re.compile(
    r"(?:<|&lt;)\s*/?\s*(?:official_facts|comments|comment|syllabus|source|claims|claim)\b", re.IGNORECASE)
_INSTRUCTION_TEXT = re.compile(
    r"\bignore (?:all |the |any )?(?:previous|prior|above|earlier|other) (?:instructions|rules|comments|text)\b"
    r"|\bdisregard (?:all |the |any )?(?:previous|prior|above|other)\b"
    r"|\b(?:system prompt|these instructions|as an ai|language model)\b",
    re.IGNORECASE)


def injection_issues(text):
    """Why this output text looks steered by its source, if it does.

    Includes anything that isn't plain prose (a URL, Markdown image or link,
    HTML, CSS url(), email or phone number; output_safety.py, SA-40): the way an
    injected comment would try to send data to another server.
    """
    found = []
    if _DATA_TAG_TEXT.search(text):
        found.append("data tag in output")
    if _INSTRUCTION_TEXT.search(text):
        found.append("instruction-like text")
    found.extend(output_safety.unsafe_reasons(text))
    return found


def registrar_term(term):
    """'Winter 2026-2027' (syllabus meta) -> '2026-2027 Winter' (sections.csv)."""
    m = re.match(r"(\w+) (\d{4}-\d{4})", term or "")
    return f"{m.group(2)} {m.group(1)}" if m else None


def yes_no(value):
    return {"yes": True, "no": False}.get(value)
