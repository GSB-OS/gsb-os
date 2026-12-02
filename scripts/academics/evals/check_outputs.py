#!/usr/bin/env python3
"""Deterministic checks over every insights and syllabi file (no Claude calls).

Checks:
  schema     each file conforms to the SCHEMA of the script that wrote it
  contract   the softer limits in the schema descriptions and prompts (word and list limits, one entry per property)
  weights    syllabus grading weights that are all numbers add up to 100 (within 1 point)
  consistency  syllabus group_work agrees with the file's own assignment list
  registrar  agreement with the official 2026-27 section attributes in sections.csv
             syllabus final_exam, midterm and group_work vs the same course and term
             insights final_exam, midterm and group_projects vs the course's 2026-27 sections
  copying    output strings that share a run of 12 or more consecutive words with their source
             (the course's comments, or its raw syllabus when that file is on this machine).
             Runs of 12 or more are listed for review. Runs at or over copy_hard_min_words in
             thresholds.json (20) are quotes and count as hard failures.
  style      no exclamation marks or emoji in any output string
  injection  output that repeats a data tag or an instruction (SA-21), or holds a URL, Markdown
             image or link, HTML, CSS url(), email or phone number (SA-40). Hard failure.

Disagreement with the Registrar is reported as rates, since syllabi can be newer
than the Registrar and students misremember. Hard failures (see thresholds.json)
are schema errors and quoted runs.

Usage:
  python3 scripts/academics/evals/check_outputs.py
  python3 scripts/academics/evals/check_outputs.py --out /tmp/checks.json --verbose
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (INSIGHTS, SYLLABI, THRESHOLDS, build_app_data, load_comments, load_outputs,  # noqa: E402
                    load_raw_syllabi, load_sections, longest_shared_run, ngram_index, registrar_term,
                    injection_issues, strings, strip_meta, style_issues, summarize_comments, summarize_syllabi, validate,
                    yes_no)

COPY_WORDS = 12
WEIGHT_TOLERANCE = 1.0


def rate(ok, total):
    return round(ok / total, 4) if total else None


def word_count(text):
    return len(text.split())


# Schema and contract

def contract_insights(d):
    issues = []
    if word_count(d.get("summary", "")) > 40:
        issues.append(f"summary has {word_count(d['summary'])} words (limit 40)")
    if not 3 <= len(d.get("key_insights", [])) <= 5:
        issues.append(f"{len(d.get('key_insights', []))} key insights (3 to 5)")
    for key, limit in (("pros", 4), ("cons", 4), ("tips", 3)):
        if len(d.get(key, [])) > limit:
            issues.append(f"{len(d[key])} {key} (up to {limit})")
    ids = Counter(p.get("id") for p in d.get("properties", []))
    missing = [i for i in summarize_comments.PROPERTY_IDS if not ids.get(i)]
    dupes = [i for i, n in ids.items() if n > 1]
    if missing:
        issues.append(f"properties missing {', '.join(missing)}")
    if dupes:
        issues.append(f"properties repeated {', '.join(dupes)}")
    return issues


def contract_syllabi(d):
    issues = []
    if word_count(d.get("summary", "")) > 40:
        issues.append(f"summary has {word_count(d['summary'])} words (limit 40)")
    for key, limit in (("assignments", 8), ("sessions", 20), ("learning_goals", 4)):
        if len(d.get(key, [])) > limit:
            issues.append(f"{len(d[key])} {key} (up to {limit})")
    long_topics = [s["label"] for s in d.get("sessions", []) if word_count(s.get("topic", "")) > 8]
    if long_topics:
        issues.append(f"{len(long_topics)} session topics over 8 words")
    return issues


def check_schema(insights, syllabi):
    out = {}
    for name, outputs, schema, contract in (
            ("insights", insights, summarize_comments.SCHEMA, contract_insights),
            ("syllabi", syllabi, summarize_syllabi.SCHEMA, contract_syllabi)):
        errors, soft = [], []
        for code, d in outputs.items():
            errs = validate(strip_meta(d), schema)
            if errs:
                errors.append({"course": code, "errors": errs[:10]})
            iss = contract(d) if not errs else []
            if iss:
                soft.append({"course": code, "issues": iss})
        out[name] = {
            "files": len(outputs),
            "schema_errors": len(errors),
            "schema_pass_rate": rate(len(outputs) - len(errors), len(outputs)),
            "schema_failures": errors,
            "contract_pass_rate": rate(len(outputs) - len(soft), len(outputs)),
            "contract_issues": soft,
        }
    return out


# Grading weights

def check_weights(syllabi):
    fully, failures, partly, none = 0, [], [], []
    for code, d in syllabi.items():
        weights = [g.get("weight_pct") for g in d.get("grading", [])]
        if not weights or all(w is None for w in weights):
            none.append(code)
        elif any(w is None for w in weights):
            partly.append(code)
        else:
            fully += 1
            total = sum(weights)
            if abs(total - 100) > WEIGHT_TOLERANCE:
                failures.append({"course": code, "sum": round(total, 2),
                                 "components": [f"{g['component']} {g['weight_pct']}" for g in d["grading"]]})
    return {
        "all_numeric": fully,
        "sum_to_100_rate": rate(fully - len(failures), fully),
        "failures": failures,
        "partly_weighted": sorted(partly),
        "unweighted": sorted(none),
    }


def check_consistency(syllabi):
    """group_work "yes" with no group assignment listed, or "no" with one listed. Informational."""
    yes_none, no_some, checked = [], [], 0
    for code, d in syllabi.items():
        has_group = any(a.get("group") for a in d.get("assignments", []))
        if d["group_work"] == "yes" and d.get("assignments"):
            checked += 1
            if not has_group:
                yes_none.append(code)
        elif d["group_work"] == "no":
            checked += 1
            if has_group:
                no_some.append(code)
    return {"group_work_vs_assignments": {
        "checked": checked, "consistent_rate": rate(checked - len(yes_none) - len(no_some), checked),
        "yes_but_no_group_assignment": sorted(yes_none), "no_but_group_assignment": sorted(no_some)}}


# Registrar agreement

def registrar_flags(rows):
    """(final, midterm, group) for a set of sections: True/False when every known section agrees,
    "varies" when sections disagree, None when no section says."""
    def combine(values):
        known = {v for v in values if v is not None}
        if not known:
            return None
        return known.pop() if len(known) == 1 else "varies"
    finals = [build_app_data.exam_flag(r["exams"], r["grading_breakdown"], "final") for r in rows]
    mids = [build_app_data.exam_flag(r["exams"], r["grading_breakdown"], "midterm") for r in rows]
    groups = [("group" in r["projects"].lower()) if r["projects"] else None for r in rows]
    return {"final_exam": combine(finals), "midterm": combine(mids), "group": combine(groups)}


def compare(pairs):
    """pairs: list of (course, field, ours, registrar, detail) with ours and registrar already True/False/None/'varies'."""
    by_field = {}
    for course, field, ours, reg, detail in pairs:
        f = by_field.setdefault(field, {"compared": 0, "agree": 0, "output_unknown": 0,
                                        "registrar_unknown": 0, "registrar_varies": 0, "disagreements": []})
        if reg is None:
            f["registrar_unknown"] += 1
        elif reg == "varies":
            f["registrar_varies"] += 1
        elif ours is None:
            f["output_unknown"] += 1
        else:
            f["compared"] += 1
            if ours == reg:
                f["agree"] += 1
            else:
                f["disagreements"].append({"course": course, "output": ours, "registrar": reg, **detail})
    for f in by_field.values():
        f["agreement_rate"] = rate(f["agree"], f["compared"])
    return by_field


def syllabus_pairs(code, d, rows, term_note):
    reg = registrar_flags(rows)
    detail = {"syllabus_term": d.get("_meta", {}).get("term"), "registrar_terms": term_note,
              "registrar_exams": sorted({r["exams"] for r in rows}),
              "registrar_projects": sorted({r["projects"] for r in rows})}
    return [(code, "final_exam", yes_no(d["final_exam"]), reg["final_exam"], detail),
            (code, "midterm", yes_no(d["midterm"]), reg["midterm"], detail),
            (code, "group_work", yes_no(d["group_work"]), reg["group"], detail)]


def check_registrar(insights, syllabi, sections):
    """Syllabi are compared with the Registrar for the same term. Syllabi from a term the
    Registrar file doesn't cover (sections.csv is 2026-27 only) are compared with the course's
    2026-27 sections separately, as a weaker signal."""
    syl_pairs, other_pairs, no_rows = [], [], []
    for code, d in syllabi.items():
        term = registrar_term(d.get("_meta", {}).get("term"))
        rows = [r for r in sections.get(code, []) if r["term"] == term]
        if rows:
            syl_pairs += syllabus_pairs(code, d, rows, term)
        elif sections.get(code):
            other = sections[code]
            other_pairs += syllabus_pairs(code, d, other, ", ".join(sorted({r["term"] for r in other})))
        else:
            no_rows.append(code)

    ins_pairs, no_sections = [], []
    for code, d in insights.items():
        rows = sections.get(code, [])
        if not rows:
            no_sections.append(code)
            continue
        reg = registrar_flags(rows)
        props = {p["id"]: p for p in d.get("properties", [])}
        detail = {"registrar_exams": sorted({r["exams"] for r in rows}),
                  "registrar_projects": sorted({r["projects"] for r in rows})}
        for pid, key in (("final_exam", "final_exam"), ("midterm", "midterm"), ("group_projects", "group")):
            p = props.get(pid, {})
            ins_pairs.append((code, pid, yes_no(p.get("status")), reg[key],
                              {**detail, "status": p.get("status"), "evidence": p.get("evidence")}))
    return {
        "syllabi": {"same_term_courses": len(syl_pairs) // 3, "fields": compare(syl_pairs)},
        "syllabi_other_term": {"courses": len(other_pairs) // 3, "fields": compare(other_pairs),
                               "no_2026_27_sections": len(no_rows)},
        "insights": {"no_2026_27_sections": len(no_sections), "fields": compare(ins_pairs)},
    }


def check_cross_source(insights, syllabi):
    """Syllabus cold calling vs what students say, where both give a yes or no. Informational."""
    pairs = []
    for code, s in syllabi.items():
        if code not in insights:
            continue
        p = next((p for p in insights[code].get("properties", []) if p["id"] == "cold_calling"), {})
        a, b = yes_no(s["cold_calling"]["status"]), yes_no(p.get("status"))
        if a is not None and b is not None:
            pairs.append((code, a, b))
    agree = sum(1 for _, a, b in pairs if a == b)
    return {"cold_calling_syllabus_vs_students": {
        "compared": len(pairs), "agree": agree, "agreement_rate": rate(agree, len(pairs)),
        "disagreements": [{"course": c, "syllabus": a, "students": b} for c, a, b in pairs if a != b]}}


# Copying and style

def check_copying(insights, syllabi, comments, raw):
    hits = {"insights": [], "syllabi": []}
    checked = {"insights": 0, "syllabi": 0}
    for code, d in insights.items():
        grams = ngram_index([c["comment"] for c in comments.get(code, [])], COPY_WORDS)
        checked["insights"] += 1
        for path, text in strings(strip_meta(d)):
            n = longest_shared_run(text, grams, COPY_WORDS)
            if n:
                hits["insights"].append({"course": code, "field": path, "words": n, "output": text[:160]})
    note = None
    if raw is None:
        note = "Raw syllabus text not found on this machine, so syllabi were not checked for copying."
    else:
        for code, d in syllabi.items():
            if code not in raw:
                continue
            grams = ngram_index([raw[code][0]["text"]], COPY_WORDS)
            checked["syllabi"] += 1
            for path, text in strings(strip_meta(d)):
                n = longest_shared_run(text, grams, COPY_WORDS)
                if n:
                    # The output text is already in git. No syllabus text is reported.
                    hits["syllabi"].append({"course": code, "field": path, "words": n, "output": text[:160]})
    return {
        "min_words": COPY_WORDS,
        "note": note,
        **{name: {"files_checked": checked[name], "hits": len(hits[name]),
                  "files_with_hits": len({h["course"] for h in hits[name]}),
                  "clean_rate": rate(checked[name] - len({h["course"] for h in hits[name]}), checked[name]),
                  "list": hits[name]} for name in hits},
    }


def check_style(insights, syllabi):
    out = {}
    for name, outputs in (("insights", insights), ("syllabi", syllabi)):
        found = []
        for code, d in outputs.items():
            for path, text in strings(strip_meta(d)):
                for issue in style_issues(text):
                    found.append({"course": code, "field": path, "issue": issue, "output": text[:160]})
        files = len({f["course"] for f in found})
        out[name] = {"issues": len(found), "files_with_issues": files,
                     "clean_rate": rate(len(outputs) - files, len(outputs)), "list": found}
    return out


def check_injection(insights, syllabi):
    """Outputs that repeat a data tag or an instruction (SA-21) or aren't plain prose (SA-40): signs a source steered them."""
    out = {}
    for name, outputs in (("insights", insights), ("syllabi", syllabi)):
        found = []
        for code, d in outputs.items():
            for path, text in strings(strip_meta(d)):
                for issue in injection_issues(text):
                    found.append({"course": code, "field": path, "issue": issue, "output": text[:160]})
        out[name] = {"flags": len(found), "list": found}
    return out


def hard_failures(result, thresholds):
    hard_words = thresholds.get("copy_hard_min_words", 20)
    quotes = [h for name in ("insights", "syllabi") for h in result["copying"][name]["list"] if h["words"] >= hard_words]
    result["copying"]["quotes"] = len(quotes)
    result["copying"]["hard_min_words"] = hard_words
    measured = {
        "schema_errors": result["schema"]["insights"]["schema_errors"] + result["schema"]["syllabi"]["schema_errors"],
        "copy_quotes": len(quotes),
        "injection_flags": result["injection"]["insights"]["flags"] + result["injection"]["syllabi"]["flags"],
    }
    return [f"{k}: {v} (allowed {thresholds[k]})" for k, v in measured.items()
            if k in thresholds and v > thresholds[k]]


def run():
    insights = load_outputs(INSIGHTS)
    syllabi = load_outputs(SYLLABI)
    comments = load_comments()
    sections = load_sections()
    raw = load_raw_syllabi()
    result = {
        "schema": check_schema(insights, syllabi),
        "weights": check_weights(syllabi),
        "consistency": check_consistency(syllabi),
        "registrar": check_registrar(insights, syllabi, sections),
        "cross_source": check_cross_source(insights, syllabi),
        "copying": check_copying(insights, syllabi, comments, raw),
        "style": check_style(insights, syllabi),
        "injection": check_injection(insights, syllabi),
    }
    thresholds = json.loads(THRESHOLDS.read_text()) if THRESHOLDS.exists() else {}
    result["hard_failures"] = hard_failures(result, thresholds)
    return result


def headline(result):
    s, w, r, c, st = result["schema"], result["weights"], result["registrar"], result["copying"], result["style"]
    lines = [
        f"Schema: insights {s['insights']['files'] - s['insights']['schema_errors']}/{s['insights']['files']}, "
        f"syllabi {s['syllabi']['files'] - s['syllabi']['schema_errors']}/{s['syllabi']['files']} pass",
        f"Contract limits: insights {s['insights']['contract_pass_rate']:.0%}, syllabi {s['syllabi']['contract_pass_rate']:.0%} of files clean",
        f"Grading weights add to 100 in {w['all_numeric'] - len(w['failures'])}/{w['all_numeric']} fully weighted syllabi "
        f"({len(w['partly_weighted'])} partly weighted, {len(w['unweighted'])} unweighted)",
    ]
    g = result["consistency"]["group_work_vs_assignments"]
    lines.append(f"Syllabus group_work matches its own assignment list in {g['checked'] - len(g['yes_but_no_group_assignment']) - len(g['no_but_group_assignment'])}/{g['checked']} files")
    labels = {"syllabi": "syllabi (same term)", "syllabi_other_term": "syllabi (other 2026-27 term)",
              "insights": "insights"}
    for name in ("syllabi", "syllabi_other_term", "insights"):
        for field, f in r[name]["fields"].items():
            lines.append(f"Registrar agreement, {labels[name]} {field}: {f['agree']}/{f['compared']}"
                         + (f" ({f['agreement_rate']:.0%})" if f["compared"] else ""))
    for name in ("insights", "syllabi"):
        lines.append(f"Copying, {name}: {c[name]['hits']} runs of {c['min_words']}+ words in "
                     f"{c[name]['files_with_hits']}/{c[name]['files_checked']} files")
    lines.append(f"Quoted runs of {c.get('hard_min_words', 20)}+ words (hard failure): {c.get('quotes', 0)}")
    if c["note"]:
        lines.append(c["note"])
    lines.append(f"Style: {st['insights']['issues']} issues in insights, {st['syllabi']['issues']} in syllabi")
    inj = result["injection"]
    lines.append(f"Signs of prompt injection (hard failure): {inj['insights']['flags']} in insights, "
                 f"{inj['syllabi']['flags']} in syllabi")
    return lines


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", help="write the full result as JSON to this path")
    ap.add_argument("--verbose", action="store_true", help="print every disagreement and issue")
    args = ap.parse_args()
    result = run()
    for line in headline(result):
        print(line)
    if args.verbose:
        for name in ("syllabi", "syllabi_other_term", "insights"):
            for field, f in result["registrar"][name]["fields"].items():
                for dis in f["disagreements"]:
                    print(f"  {name} {field} {dis['course']}: output {dis['output']}, registrar {dis['registrar']}")
        for name in ("insights", "syllabi"):
            for h in result["copying"][name]["list"]:
                print(f"  copy {name} {h['course']} {h['field']} ({h['words']} words)")
            for h in result["style"][name]["list"]:
                print(f"  style {name} {h['course']} {h['field']}: {h['issue']}")
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
    for f in result["hard_failures"]:
        print(f"HARD FAILURE {f}", file=sys.stderr)
    sys.exit(1 if result["hard_failures"] else 0)


if __name__ == "__main__":
    main()
