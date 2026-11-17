#!/usr/bin/env python3
"""Run the Academics evals and write the report.

Always runs check_outputs.py (deterministic checks) and eval_golden.py (golden
labels). With --judge it also runs judge.py, which calls Claude on the owner's
subscription. Without --judge, the newest judge-<date>.json in
data/academics/evals/ is carried into the summary so the headline numbers stay
complete.

Writes data/academics/evals/report-<YYYY-MM-DD>.json (everything) and
data/academics/evals/latest.md (short summary). Exits 1 only on hard failures
(schema errors or quoted runs, see thresholds.json).

Usage:
  python3 scripts/academics/evals/run_evals.py
  python3 scripts/academics/evals/run_evals.py --judge --sample 8 --jobs 3
"""

import argparse
import datetime
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_outputs  # noqa: E402
import eval_golden  # noqa: E402
from common import REPORTS, ROOT  # noqa: E402


def pct(x):
    return "n/a" if x is None else f"{x:.0%}"


def plain(text):
    """Judge reasons are model text. Keep the report's punctuation plain."""
    return text.replace("; ", ", ").replace(" \u2014 ", ", ").replace("\u2014", ", ")


def yn(v):
    return {True: "yes", False: "no"}.get(v, v)


def latest_judge():
    files = sorted(REPORTS.glob("judge-*.json"))
    if not files:
        return None, None
    return json.loads(files[-1].read_text()), files[-1].name


def markdown(report):
    c, g, j = report["checks"], report["golden"], report.get("judge")
    s, w, r, cp, st = c["schema"], c["weights"], c["registrar"], c["copying"], c["style"]
    out = [f"# Academics evals, {report['date']}", ""]
    if report["hard_failures"]:
        out += ["The run has hard failures and exits with an error.", ""]
        out += [f"- {f}" for f in report["hard_failures"]] + [""]
    else:
        out += ["No hard failures. Schema errors and quoted runs are both within thresholds.json.", ""]

    out += ["## Deterministic checks", "",
            "| Check | Insights | Syllabi |", "|---|---|---|",
            f"| Files | {s['insights']['files']} | {s['syllabi']['files']} |",
            f"| Schema pass | {pct(s['insights']['schema_pass_rate'])} | {pct(s['syllabi']['schema_pass_rate'])} |",
            f"| Word and list limits met | {pct(s['insights']['contract_pass_rate'])} | {pct(s['syllabi']['contract_pass_rate'])} |",
            f"| Runs of {cp['min_words']}+ words shared with the source | {cp['insights']['hits']} | {cp['syllabi']['hits']} |",
            f"| Exclamation marks or emoji | {st['insights']['issues']} | {st['syllabi']['issues']} |", ""]
    out += [f"Grading weights add up to 100 in {w['all_numeric'] - len(w['failures'])} of the "
            f"{w['all_numeric']} syllabi where every weight is a number. {len(w['partly_weighted'])} are partly "
            f"weighted and {len(w['unweighted'])} give no weights.", ""]
    gw = c["consistency"]["group_work_vs_assignments"]
    odd = gw["yes_but_no_group_assignment"] + gw["no_but_group_assignment"]
    out += [f"Syllabus group_work matches the file's own assignment list in {gw['checked'] - len(odd)} of "
            f"{gw['checked']} files." + (f" The others are {', '.join(odd)}." if odd else ""), ""]
    if cp["note"]:
        out += [cp["note"], ""]

    out += ["## Agreement with the Registrar", "",
            "Disagreement is expected now and then, since syllabi can be newer than the Registrar and students "
            "misremember, so these are rates to watch.", "",
            "| Comparison | Field | Agree | Rate |", "|---|---|---|---|"]
    names = {"syllabi": "Syllabus, same term", "syllabi_other_term": "Syllabus, other 2026-27 term",
             "insights": "Comment summary"}
    for key, label in names.items():
        for field, f in r[key]["fields"].items():
            out.append(f"| {label} | {field} | {f['agree']}/{f['compared']} | {pct(f['agreement_rate'])} |")
    dis = [(names[k], field, d) for k in names for field, f in r[k]["fields"].items() for d in f["disagreements"]]
    if dis:
        out += ["", "Each disagreement is listed below.", ""]
        for label, field, d in dis:
            reg = d.get("registrar_exams") if field in ("final_exam", "midterm") else d.get("registrar_projects")
            out.append(f"- {d['course']}, {label.lower()}, {field}. Output says {yn(d['output'])}, "
                       f"Registrar says {yn(d['registrar'])} ({', '.join(x for x in reg if x) or 'blank'}).")
    out.append("")

    t = g["totals"]
    out += ["## Golden set", "",
            f"{g['courses']} courses with labels drafted by an AI agent from the source text. "
            f"{g['checked_by_owner']} have been checked by the module owner so far. "
            "Accuracy counts any accepted value, strict accuracy only the preferred one.", "",
            "| Field | Correct | Accuracy | Strict |", "|---|---|---|---|",
            f"| All syllabus facts | {t['syllabus']['correct']}/{t['syllabus']['n']} | {pct(t['syllabus']['accuracy'])} | {pct(t['syllabus']['strict_accuracy'])} |",
            f"| All comment properties | {t['comments']['correct']}/{t['comments']['n']} | {pct(t['comments']['accuracy'])} | {pct(t['comments']['strict_accuracy'])} |"]
    for key, f in g["fields"].items():
        out.append(f"| {key} | {f['correct']}/{f['n']} | {pct(f['accuracy'])} | {pct(f['strict_accuracy'])} |")
    if g["misses"]:
        out += ["", "Each miss is listed below.", ""]
        out += [f"- {m['course']} {m['field']} is {m['output']!r}, the label accepts {m['expected']} "
                f"({m['confidence']} confidence)." for m in g["misses"]]
    out.append("")

    out += ["## LLM judge", ""]
    if not j:
        out += ["The judge has not been run yet. Run with --judge.", ""]
    else:
        src = f" Carried over from {report['judge_file']}." if report.get("judge_file") else ""
        out += [f"Run on {j['date']} with effort {j['effort']} and seed {j['seed']}: {j['calls']} Claude calls, "
                f"{len(j['failed_calls'])} failed, {j['wall_seconds'] / 60:.1f} minutes of wall time.{src}", "",
                "| Pipeline | Courses | Claims | Supported | Unsupported | Contradicted | Faithfulness |",
                "|---|---|---|---|---|---|---|"]
        for name, p in j["pipelines"].items():
            cnt = p["counts"]
            out.append(f"| {name} | {len(p['courses'])} | {p['claims']} | {cnt.get('supported', 0)} | "
                       f"{cnt.get('unsupported', 0)} | {cnt.get('contradicted', 0)} | {pct(p['faithfulness'])} |")
        for name, p in j["pipelines"].items():
            if p["flagged"]:
                out += ["", f"The judge flagged these claims in {name}, with its reason.", ""]
                out += [f"- {f['course']} {f['field']} ({f['verdict']}). {plain(f['reason'])}" for f in p["flagged"]]
        out += ["", "The claim texts are in the JSON report.", ""]
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--judge", action="store_true", help="also run the LLM judge (uses the Claude subscription)")
    ap.add_argument("--sample", type=int, default=8, help="judge: courses per pipeline")
    ap.add_argument("--seed", type=int, default=193, help="judge: sampling seed")
    ap.add_argument("--jobs", type=int, default=2, help="judge: requests at the same time")
    args = ap.parse_args()

    today = datetime.date.today().isoformat()
    REPORTS.mkdir(parents=True, exist_ok=True)
    checks = check_outputs.run()
    golden = eval_golden.run()
    report = {"date": today, "checks": checks, "golden": golden, "hard_failures": checks["hard_failures"]}
    if args.judge:
        import judge
        result = judge.run(sample=args.sample, seed=args.seed, jobs=args.jobs,
                           log=lambda m: print(m, file=sys.stderr))
        (REPORTS / f"judge-{today}.json").write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
        report["judge"] = result
    else:
        report["judge"], report["judge_file"] = latest_judge()

    (REPORTS / f"report-{today}.json").write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n")
    (REPORTS / "latest.md").write_text(markdown(report) + "\n")
    lines = check_outputs.headline(checks) + eval_golden.headline(golden)
    if report["judge"]:
        import judge
        lines += judge.headline(report["judge"])
    for line in lines:
        print(line)
    print(f"Wrote {(REPORTS / f'report-{today}.json').relative_to(ROOT)} and {(REPORTS / 'latest.md').relative_to(ROOT)}",
          file=sys.stderr)
    for f in report["hard_failures"]:
        print(f"HARD FAILURE {f}", file=sys.stderr)
    sys.exit(1 if report["hard_failures"] else 0)


if __name__ == "__main__":
    main()
