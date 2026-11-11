#!/usr/bin/env python3
"""Summarize each course's evaluation comments with Claude, using your Claude subscription.

For every course with written comments in data/academics/evaluation-comments-2024-26.csv,
sends the comments (plus the official course properties) to Claude and saves a
structured summary to data/academics/insights/<slug>.json:

  summary, key_insights, pros, cons, best_for, tips, workload,
  properties (cold calling, group projects, final exam, ... as yes/no/mixed/unclear),
  themes (label, sentiment, prevalence), instructor_notes

Then re-run build_app_data.py to merge the summaries into the app.

It calls Claude through Claude Code's headless mode (`claude -p`) signed in with
your Claude account (OAuth), so it uses your Claude subscription. No API key:
ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN are removed from the environment for each call.

Setup (once): sign in with your Claude account
  claude auth login            # opens the browser; pick your Claude subscription account
(If `claude` isn't on your PATH, set CLAUDE_BIN to the binary, e.g. the one bundled
with the Claude desktop app.)

Usage (standard library only):
  python3 scripts/academics/summarize_comments.py --only "STRAMGT 353" "OIT 274"
  python3 scripts/academics/summarize_comments.py --limit 10
  python3 scripts/academics/summarize_comments.py --jobs 3       # all remaining, 3 at a time

Each course is one request; usage counts against your subscription's limits.
Courses that already have a summary are skipped unless you pass --force.
"""

import argparse
import csv
import glob
import json
import os
import re
import shutil
import subprocess
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"
OUT = DATA / "insights"
MODEL = "opus"  # Claude Code alias for the current Opus model

PROPERTY_IDS = [
    "cold_calling", "group_projects", "final_exam", "midterm", "case_method",
    "guest_speakers", "heavy_reading", "quantitative", "attendance_strict", "practical_skills",
]

SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["summary", "key_insights", "pros", "cons", "best_for", "tips",
                 "workload", "properties", "themes", "instructor_notes"],
    "properties": {
        "summary": {"type": "string", "description": "One or two sentences, at most 40 words."},
        "key_insights": {"type": "array", "items": {"type": "string"}, "description": "3 to 5 short insights."},
        "pros": {"type": "array", "items": {"type": "string"}, "description": "Up to 4."},
        "cons": {"type": "array", "items": {"type": "string"}, "description": "Up to 4."},
        "best_for": {"type": "string", "description": "Who should take it, one sentence."},
        "tips": {"type": "array", "items": {"type": "string"}, "description": "Practical tips for prep, bidding or doing well. Up to 3."},
        "workload": {
            "type": "object", "additionalProperties": False, "required": ["level", "note"],
            "properties": {
                "level": {"type": "string", "enum": ["light", "moderate", "heavy", "unclear"]},
                "note": {"type": "string", "description": "One short sentence."},
            },
        },
        "properties": {
            "type": "array",
            "items": {
                "type": "object", "additionalProperties": False, "required": ["id", "status", "evidence"],
                "properties": {
                    "id": {"type": "string", "enum": PROPERTY_IDS},
                    "status": {"type": "string", "enum": ["yes", "no", "mixed", "unclear"]},
                    "evidence": {"type": "string", "description": "Short paraphrase of what students say, or why it's unclear."},
                },
            },
        },
        "themes": {
            "type": "array",
            "items": {
                "type": "object", "additionalProperties": False, "required": ["label", "sentiment", "prevalence"],
                "properties": {
                    "label": {"type": "string", "description": "Two to five words."},
                    "sentiment": {"type": "string", "enum": ["positive", "negative", "mixed"]},
                    "prevalence": {"type": "string", "enum": ["most", "many", "some", "few"]},
                },
            },
        },
        "instructor_notes": {
            "type": "array",
            "items": {
                "type": "object", "additionalProperties": False, "required": ["instructor", "note"],
                "properties": {"instructor": {"type": "string"}, "note": {"type": "string"}},
            },
        },
    },
}

SYSTEM = """You summarize anonymous Stanford GSB course evaluation comments for an internal, \
Stanford-login-only course catalog that MBA students use to choose classes.

Rules:
- Base everything on the comments and official course facts provided. If the comments don't \
say something, mark it "unclear" rather than guessing.
- Paraphrase. Never quote a comment word for word, and never include anything that could \
identify a student.
- Instructor notes are about teaching style and course delivery only, fair and specific.
- Plain, brief, classmate-to-classmate tone. Sentence case. No exclamation marks, no emoji.
- Return exactly one entry in "properties" for each property id."""


def slugify(code):
    return re.sub(r"[^a-z0-9]+", "-", code.lower()).strip("-")


def load_inputs():
    comments = defaultdict(list)
    with open(DATA / "evaluation-comments-2024-26.csv", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            comments[r["course_code"]].append(r)
    official = {}
    app = ROOT / "prototype" / "data" / "academics" / "courses.json"
    if app.exists():
        for c in json.loads(app.read_text()):
            official[c["code"]] = c
    return comments, official


def build_prompt(code, rows, course):
    facts = {
        "title": course.get("title") if course else None,
        "category": course.get("category") if course else None,
        "official_properties": course.get("official") if course else None,
    }
    lines = [
        f"[{r['term']} · {r['instructors']} · content {r['content_rating']}/5, teaching {r['teaching_rating']}/5, "
        f"learning {r['learning_rating']}/5 · background {r['background_in_subject'] or '?'}] {r['comment']}"
        for r in rows
    ]
    return (
        f"Course: {code}\nOfficial facts (from the registrar; trust these over comments for exams and projects):\n"
        f"{json.dumps(facts, ensure_ascii=False)}\n\n"
        f"{len(rows)} evaluation comments, one per line:\n" + "\n".join(lines) +
        "\n\nSummarize what students say about this course."
    )


class NotSignedIn(Exception):
    pass


class UsageLimit(Exception):
    pass


def find_claude():
    """The Claude Code CLI: CLAUDE_BIN, then PATH, then the copy bundled with the desktop app."""
    if os.environ.get("CLAUDE_BIN"):
        return os.environ["CLAUDE_BIN"]
    if shutil.which("claude"):
        return shutil.which("claude")
    bundled = sorted(glob.glob(os.path.expanduser(
        "~/Library/Application Support/Claude/claude-code/*/*/claude.app/Contents/MacOS/claude")))
    if bundled:
        return bundled[-1]
    sys.exit("Claude Code CLI not found. Install it or set CLAUDE_BIN to its path.")


def subscription_env():
    """Environment without API credentials, so the CLI uses the Claude account login (OAuth)."""
    env = dict(os.environ)
    for k in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX"):
        env.pop(k, None)
    return env


def check_signed_in(claude):
    out = subprocess.run([claude, "auth", "status"], capture_output=True, text=True, env=subscription_env())
    try:
        status = json.loads(out.stdout)
    except json.JSONDecodeError:
        return  # older CLI: let the first request tell us
    if not status.get("loggedIn"):
        raise NotSignedIn()


def summarize(claude, code, rows, course):
    cmd = [
        claude, "-p",
        "--model", MODEL,
        "--effort", "medium",
        "--system-prompt", SYSTEM,
        "--json-schema", json.dumps(SCHEMA),
        "--output-format", "json",
        "--tools", "",                 # no tools: it only reads the prompt
        "--strict-mcp-config",         # and loads no MCP servers
        "--setting-sources", "",       # ignore user/project settings and hooks
        "--no-session-persistence",
    ]
    out = subprocess.run(cmd, input=build_prompt(code, rows, course), capture_output=True,
                         text=True, env=subscription_env(), cwd="/tmp", timeout=900)
    try:
        res = json.loads(out.stdout)
    except json.JSONDecodeError:
        raise RuntimeError((out.stderr or out.stdout).strip()[:300] or f"exit {out.returncode}")
    if res.get("is_error") or res.get("subtype", "success") != "success":
        msg = str(res.get("result") or res.get("terminal_reason") or res)[:300]
        low = msg.lower()
        if "log in" in low or "login" in low or "not logged" in low or "authenticat" in low:
            raise NotSignedIn()
        if "limit" in low:
            raise UsageLimit(msg)
        raise RuntimeError(msg)
    data = res.get("structured_output")
    if data is None:
        data = json.loads(res["result"])
    model = next(iter(res.get("modelUsage") or {}), MODEL)
    data["_meta"] = {"model": model, "via": "Claude subscription (claude -p)",
                     "comments": len(rows), "terms": sorted({r["term"] for r in rows})}
    return data


def is_done(path):
    """A course is done if it has a real (non-sample) summary."""
    if not path.exists():
        return False
    try:
        return not json.loads(path.read_text()).get("_meta", {}).get("sample")
    except json.JSONDecodeError:
        return False


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--only", nargs="*", help="course codes, e.g. \"STRAMGT 353\"")
    ap.add_argument("--limit", type=int, help="stop after this many new summaries")
    ap.add_argument("--jobs", type=int, default=2, help="courses to summarize at the same time (default 2)")
    ap.add_argument("--force", action="store_true", help="redo courses that already have a summary")
    args = ap.parse_args()

    comments, official = load_inputs()
    codes = args.only or sorted(comments, key=lambda c: -len(comments[c]))
    OUT.mkdir(parents=True, exist_ok=True)
    claude = find_claude()
    try:
        check_signed_in(claude)
    except NotSignedIn:
        sys.exit("Claude Code isn't signed in. Run `claude auth login` (or CLAUDE_BIN auth login) "
                 "and sign in with your Claude subscription account, then re-run.")

    todo = []
    for code in codes:
        if not comments.get(code):
            print(f"{code}: no comments, skipped", file=sys.stderr)
        elif args.force or not is_done(OUT / f"{slugify(code)}.json"):
            todo.append(code)
    if args.limit:
        todo = todo[:args.limit]
    print(f"Summarizing {len(todo)} courses, {args.jobs} at a time...", file=sys.stderr)

    done = failed = 0
    stop = False
    with ThreadPoolExecutor(max_workers=max(1, args.jobs)) as pool:
        futures = {pool.submit(summarize, claude, c, comments[c], official.get(c)): c for c in todo}
        for fut in as_completed(futures):
            code = futures[fut]
            try:
                data = fut.result()
            except NotSignedIn:
                stop = True
                print(f"{code}: not signed in", file=sys.stderr)
                continue
            except UsageLimit as e:
                stop = True
                print(f"{code}: subscription usage limit ({e}); re-run later to continue.", file=sys.stderr)
                continue
            except (RuntimeError, json.JSONDecodeError, subprocess.TimeoutExpired, KeyError) as e:
                failed += 1
                print(f"{code}: failed ({e}); skipped", file=sys.stderr)
                continue
            (OUT / f"{slugify(code)}.json").write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
            done += 1
            print(f"{code}: {len(comments[code])} comments summarized ({done}/{len(todo)})", file=sys.stderr)
            if stop:
                pool.shutdown(cancel_futures=True)
    print(f"{done} new summaries, {failed} failed, in {OUT.relative_to(ROOT)}. Now run build_app_data.py.",
          file=sys.stderr)
    if stop:
        sys.exit(1)


if __name__ == "__main__":
    main()
