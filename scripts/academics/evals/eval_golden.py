#!/usr/bin/env python3
"""Score the current insights and syllabi outputs against the golden labels (no Claude calls).

golden/golden.json holds hand labels for about 12 courses: syllabus facts
(final_exam, midterm, group_work, participation_pct, cold_calling.status,
ai_policy.stance, reading_load) and the ten comment properties. The labels were
drafted by an AI agent from the source text and still need the module owner's
spot check (checked_by_owner per course).

A field counts as correct when the output is one of the accepted values (or,
for participation_pct, within the label's tolerance). Strict accuracy counts
only the preferred (first) value. The report gives accuracy per field, strict
accuracy, accuracy on high-confidence labels only, a confusion table for each
categorical field (preferred label vs output) and every miss.

Usage:
  python3 scripts/academics/evals/eval_golden.py
  python3 scripts/academics/evals/eval_golden.py --out /tmp/golden.json
"""

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import GOLDEN, INSIGHTS, SYLLABI, load_outputs  # noqa: E402

SYLLABUS_FIELDS = ["final_exam", "midterm", "group_work", "participation_pct",
                   "cold_calling.status", "ai_policy.stance", "reading_load"]


def get_path(data, dotted):
    for part in dotted.split("."):
        if not isinstance(data, dict):
            return None
        data = data.get(part)
    return data


def matches(label, value):
    if "tolerance" in label and not isinstance(label["expected"], list):
        exp = label["expected"]
        if exp is None or value is None:
            return exp is None and value is None
        return abs(float(value) - float(exp)) <= label["tolerance"]
    return value in label["expected"]


def preferred(label):
    exp = label["expected"]
    return exp[0] if isinstance(exp, list) else exp


def score(golden, insights, syllabi):
    fields = defaultdict(lambda: {"n": 0, "correct": 0, "strict": 0, "n_high": 0, "correct_high": 0,
                                  "confusion": defaultdict(lambda: defaultdict(int))})
    misses, missing_outputs = [], []
    for course in golden["courses"]:
        code = course["code"]
        for kind, labels, output in (("syllabus", course.get("syllabus"), syllabi.get(code)),
                                     ("comments", course.get("comments"), insights.get(code))):
            if not labels:
                continue
            if output is None:
                missing_outputs.append(f"{kind} {code}")
                continue
            props = {p["id"]: p for p in output.get("properties", [])} if kind == "comments" else None
            for field, label in labels.items():
                if kind == "comments":
                    p = props.get(field, {})
                    value, note = p.get("status"), p.get("evidence")
                else:
                    value, note = get_path(output, field), None
                key = f"{kind}.{field}"
                f = fields[key]
                ok = matches(label, value)
                f["n"] += 1
                f["correct"] += ok
                f["strict"] += ok and (field == "participation_pct" or value == preferred(label))
                if label["confidence"] == "high":
                    f["n_high"] += 1
                    f["correct_high"] += ok
                if field != "participation_pct":
                    f["confusion"][str(preferred(label))][str(value)] += 1
                if not ok:
                    misses.append({"course": code, "field": key, "output": value, "expected": label["expected"],
                                   "confidence": label["confidence"], "label_evidence": label["evidence"],
                                   "output_note": note})
    table = {}
    for key, f in sorted(fields.items()):
        table[key] = {
            "n": f["n"], "correct": f["correct"],
            "accuracy": round(f["correct"] / f["n"], 4) if f["n"] else None,
            "strict_accuracy": round(f["strict"] / f["n"], 4) if f["n"] else None,
            "n_high_confidence": f["n_high"],
            "accuracy_high_confidence": round(f["correct_high"] / f["n_high"], 4) if f["n_high"] else None,
            "confusion": {k: dict(v) for k, v in f["confusion"].items()},
        }
    totals = {}
    for kind in ("syllabus", "comments"):
        rows = [v for k, v in table.items() if k.startswith(kind + ".")]
        n, c = sum(r["n"] for r in rows), sum(r["correct"] for r in rows)
        strict = sum(round(r["strict_accuracy"] * r["n"]) for r in rows)
        totals[kind] = {"n": n, "correct": c, "accuracy": round(c / n, 4) if n else None,
                        "strict_correct": strict, "strict_accuracy": round(strict / n, 4) if n else None}
    return {
        "courses": len(golden["courses"]),
        "checked_by_owner": sum(1 for c in golden["courses"] if c.get("checked_by_owner")),
        "totals": totals, "fields": table, "misses": misses, "missing_outputs": missing_outputs,
    }


def run():
    golden = json.loads(GOLDEN.read_text())
    return score(golden, load_outputs(INSIGHTS), load_outputs(SYLLABI))


def headline(result):
    t = result["totals"]
    lines = [f"Golden set: {result['courses']} courses, {result['checked_by_owner']} checked by the owner",
             f"Golden accuracy, syllabus facts: {t['syllabus']['correct']}/{t['syllabus']['n']} ({t['syllabus']['accuracy']:.0%}), "
             f"strict {t['syllabus']['strict_accuracy']:.0%}",
             f"Golden accuracy, comment properties: {t['comments']['correct']}/{t['comments']['n']} ({t['comments']['accuracy']:.0%}), "
             f"strict {t['comments']['strict_accuracy']:.0%}"]
    for key, f in result["fields"].items():
        lines.append(f"  {key}: {f['correct']}/{f['n']} (strict {f['strict_accuracy']:.0%})")
    return lines


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", help="write the full result as JSON to this path")
    args = ap.parse_args()
    result = run()
    for line in headline(result):
        print(line)
    for m in result["misses"]:
        print(f"  miss {m['course']} {m['field']}: output {m['output']!r}, expected {m['expected']} ({m['confidence']})")
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
