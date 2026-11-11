#!/usr/bin/env python3
"""Summarize each course's evaluation comments with Claude.

For every course with written comments in data/academics/evaluation-comments-2024-26.csv,
sends the comments (plus the official course properties) to Claude and saves a
structured summary to data/academics/insights/<slug>.json:

  summary, key_insights, pros, cons, best_for, tips, workload,
  properties (cold calling, group projects, final exam, ... as yes/no/mixed/unclear),
  themes (label, sentiment, prevalence), instructor_notes

Then re-run build_app_data.py to merge the summaries into the app.

Setup (once):
  python3 -m venv .venv && .venv/bin/pip install -r scripts/academics/requirements.txt
  export ANTHROPIC_API_KEY=...   # or `ant auth login`; never commit a key

Usage:
  .venv/bin/python scripts/academics/summarize_comments.py --only "STRAMGT 353" "OIT 274"
  .venv/bin/python scripts/academics/summarize_comments.py --limit 10
  .venv/bin/python scripts/academics/summarize_comments.py            # all, skips done ones

Cost: one request per course (about 186 courses, a few thousand input tokens
each). Use --limit first to check the output before running everything.
"""

import argparse
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import anthropic

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "academics"
OUT = DATA / "insights"
MODEL = "claude-opus-5-5"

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


def summarize(client, code, rows, course):
    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=8000,
        system=SYSTEM,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        messages=[{"role": "user", "content": build_prompt(code, rows, course)}],
    )
    if response.stop_reason == "refusal":
        raise RuntimeError(f"refused ({getattr(response.stop_details, 'category', None)})")
    if response.stop_reason == "max_tokens":
        raise RuntimeError("hit max_tokens")
    text = next(b.text for b in response.content if b.type == "text")
    data = json.loads(text)
    data["_meta"] = {"model": response.model, "comments": len(rows),
                     "terms": sorted({r["term"] for r in rows})}
    return data


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--only", nargs="*", help="course codes, e.g. \"STRAMGT 353\"")
    ap.add_argument("--limit", type=int, help="stop after this many new summaries")
    ap.add_argument("--force", action="store_true", help="redo courses that already have a summary")
    args = ap.parse_args()

    comments, official = load_inputs()
    codes = args.only or sorted(comments, key=lambda c: -len(comments[c]))
    OUT.mkdir(parents=True, exist_ok=True)
    client = anthropic.Anthropic()
    done = 0
    for code in codes:
        rows = comments.get(code)
        if not rows:
            print(f"{code}: no comments, skipped", file=sys.stderr)
            continue
        path = OUT / f"{slugify(code)}.json"
        if path.exists() and not args.force:
            continue
        try:
            data = summarize(client, code, rows, official.get(code))
        except anthropic.RateLimitError:
            print("Rate limited; re-run later to continue where it stopped.", file=sys.stderr)
            break
        except (anthropic.AuthenticationError, TypeError):
            # TypeError: the SDK found no credentials at all.
            sys.exit("No valid Anthropic credentials: set ANTHROPIC_API_KEY or run `ant auth login`. Never commit a key.")
        except (anthropic.APIStatusError, anthropic.APIConnectionError, RuntimeError, json.JSONDecodeError) as e:
            print(f"{code}: failed ({e}); skipped", file=sys.stderr)
            continue
        path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
        done += 1
        print(f"{code}: {len(rows)} comments summarized", file=sys.stderr)
        if args.limit and done >= args.limit:
            break
    print(f"{done} new summaries in {OUT.relative_to(ROOT)}. Now run build_app_data.py.", file=sys.stderr)


if __name__ == "__main__":
    main()
