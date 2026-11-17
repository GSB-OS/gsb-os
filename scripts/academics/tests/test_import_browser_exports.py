"""Tests for import_browser_exports.py (standard library unittest).

Run from the repo root:
  python3 -m unittest discover -s scripts/academics/tests -v

The fixtures are made-up rows shaped like the local-only CSVs in data/academics/,
so no Stanford-internal data is in the repo. Syllabus entries are made up too:
real syllabus text never goes into the repo.
"""

import csv
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import import_browser_exports as imp  # noqa: E402

FIXTURES = HERE / "fixtures"
REPO_DATA = HERE.parents[2] / "data" / "academics"
CSV_FIXTURES = sorted(FIXTURES.glob("*.csv"))

SYLLABI = [
    {"url": "https://example.test/syllabus-a", "pages": 2, "text": "Sample syllabus A.\nGrading: 50% project.",
     "sections": [{"code": "TEST 101", "year": "2026-2027", "quarter": "Winter", "section": "01", "instructors": "A Example"}]},
    {"url": "https://example.test/syllabus-b", "pages": 1, "text": "Sample syllabus B.",
     "sections": [{"code": "TEST 102", "year": "2025-2026", "quarter": "Spring", "section": "01", "instructors": "B Example"}]},
]


def quiet(*_args, **_kwargs):
    pass


def read_rows(path):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path, header, rows):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=header, lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    Path(path).write_text(buf.getvalue(), encoding="utf-8")
    return Path(path)


class ImportTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.data = self.tmp / "data"
        self.exports = self.tmp / "exports"
        self.data.mkdir()
        self.exports.mkdir()
        (self.data / "raw").mkdir()
        for f in CSV_FIXTURES:
            shutil.copy(f, self.data / f.name)
        (self.data / "raw" / "syllabi-2025-27.json").write_text(
            json.dumps(SYLLABI, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def run_import(self, *paths, **kw):
        return imp.import_files(list(paths), self.data, log=quiet, **kw)

    def snapshot(self):
        return {p.relative_to(self.data): p.read_bytes() for p in sorted(self.data.rglob("*")) if p.is_file()}


class ReimportChangesNothing(ImportTestCase):
    def test_every_fixture_reimports_without_changes(self):
        before = self.snapshot()
        syllabi = self.exports / "syllabi.json"
        syllabi.write_text(json.dumps(SYLLABI), encoding="utf-8")
        report = self.run_import(*CSV_FIXTURES, syllabi)
        self.assertEqual(len(report), len(CSV_FIXTURES) + 1)
        for name, (rows_before, rows_after, changed) in report.items():
            self.assertFalse(changed, name)
            self.assertEqual(rows_before, rows_after, name)
        self.assertEqual(before, self.snapshot())

    def test_second_run_of_a_new_export_is_a_no_op(self):
        export = write_csv(self.exports / "mygsb-catalog.csv", imp.CAT_HEADER, [
            dict(read_rows(FIXTURES / "mygsb-catalog-2024-27.csv")[0], academic_year="2027-2028")])
        first = self.run_import(export)
        self.assertTrue(first["mygsb-catalog-2024-27.csv"][2])
        after_first = self.snapshot()
        second = self.run_import(export)
        self.assertFalse(second["mygsb-catalog-2024-27.csv"][2])
        self.assertEqual(after_first, self.snapshot())

    def test_dry_run_writes_nothing(self):
        before = self.snapshot()
        export = write_csv(self.exports / "mygsb-catalog.csv", imp.CAT_HEADER, [
            dict(read_rows(FIXTURES / "mygsb-catalog-2024-27.csv")[0], academic_year="2027-2028")])
        report = self.run_import(export, dry_run=True)
        self.assertTrue(report["mygsb-catalog-2024-27.csv"][2])
        self.assertEqual(before, self.snapshot())


@unittest.skipUnless((REPO_DATA / "evaluation-comments-2024-26.csv").exists(), "full data not present")
class FullDataReimport(unittest.TestCase):
    """The real committed CSVs (and the local raw syllabi, if present) re-import with no change."""

    def test_full_data(self):
        tmp = Path(tempfile.mkdtemp())
        try:
            names = ["course-evaluations-2024-26.csv", "evaluation-comments-2024-26.csv", "mygsb-catalog-2024-27.csv",
                     "elective-rounds-closed-2025-26.csv", "ats-carta.csv", "ats-carta-ratings-by-term.csv",
                     "ats-carta-reviews.csv", "ats-courses-2024-25.csv"]
            paths = []
            for n in names:
                shutil.copy(REPO_DATA / n, tmp / n)
                paths.append(REPO_DATA / n)
            raw = REPO_DATA / "raw" / "syllabi-2025-27.json"
            if raw.exists():
                (tmp / "raw").mkdir()
                shutil.copy(raw, tmp / "raw" / raw.name)
                paths.append(raw)
            report = imp.import_files(paths, tmp, log=quiet)
            for name, (_, _, changed) in report.items():
                self.assertFalse(changed, name)
            for n in names:
                self.assertEqual((REPO_DATA / n).read_bytes(), (tmp / n).read_bytes(), n)
        finally:
            shutil.rmtree(tmp)


class Evaluations(ImportTestCase):
    def test_new_term_is_added_in_sorted_place(self):
        base = read_rows(FIXTURES / "course-evaluations-2024-26.csv")[0]
        new = dict(base, term="Spring 2026-2027", comments="12")
        report = self.run_import(write_csv(self.exports / "e.csv", imp.EV_HEADER, [new]))
        rows = read_rows(self.data / "course-evaluations-2024-26.csv")
        self.assertEqual(report["course-evaluations-2024-26.csv"][:2], (len(rows) - 1, len(rows)))
        keys = [(r["course_code"], r["term"], r["instructor"]) for r in rows]
        self.assertEqual(keys, sorted(keys))
        self.assertIn(("ACCT 212", "Spring 2026-2027", base["instructor"]), keys)

    def test_copy_with_more_comments_wins_and_ties_keep_the_old_row(self):
        base = read_rows(FIXTURES / "course-evaluations-2024-26.csv")[0]
        fewer = dict(base, comments=str(int(base["comments"]) - 1), content_avg="1")
        same = dict(base, content_avg="2")
        self.run_import(write_csv(self.exports / "e.csv", imp.EV_HEADER, [fewer, same]))
        row = next(r for r in read_rows(self.data / "course-evaluations-2024-26.csv")
                   if imp.ev_key(r) == imp.ev_key(base))
        self.assertEqual(row["content_avg"], base["content_avg"])
        more = dict(base, comments=str(int(base["comments"]) + 5), content_avg="3.9")
        self.run_import(write_csv(self.exports / "e2.csv", imp.EV_HEADER, [more]))
        row = next(r for r in read_rows(self.data / "course-evaluations-2024-26.csv")
                   if imp.ev_key(r) == imp.ev_key(base))
        self.assertEqual(row["comments"], more["comments"])


class Comments(ImportTestCase):
    def test_shared_comment_gets_instructors_merged(self):
        rows = read_rows(FIXTURES / "evaluation-comments-2024-26.csv")
        shared = dict(rows[2], instructors="X Example")
        self.run_import(write_csv(self.exports / "c.csv", imp.CM_HEADER, [shared]))
        out = read_rows(self.data / "evaluation-comments-2024-26.csv")
        self.assertEqual(len(out), len(rows))
        self.assertEqual(out[2]["instructors"], rows[2]["instructors"] + "; X Example")

    def test_known_instructor_is_not_repeated(self):
        rows = read_rows(FIXTURES / "evaluation-comments-2024-26.csv")
        cotaught = rows[-1]  # "I Marinovic; D Singer"
        self.run_import(write_csv(self.exports / "c.csv", imp.CM_HEADER, [dict(cotaught, instructors="D Singer")]))
        out = read_rows(self.data / "evaluation-comments-2024-26.csv")
        self.assertEqual(out[-1]["instructors"], cotaught["instructors"])

    def test_ids_and_like_counts_are_dropped_and_text_trimmed(self):
        rows = read_rows(FIXTURES / "evaluation-comments-2024-26.csv")
        header = ["cn_evaluation_id", *imp.CM_HEADER, "numberOfPeopleLiked", "liked"]
        export = dict(rows[0], comment="  " + rows[0]["comment"] + "\n", cn_evaluation_id="123",
                      numberOfPeopleLiked="4", liked="false")
        before = self.snapshot()
        report = self.run_import(write_csv(self.exports / "c.csv", header, [export]))
        self.assertFalse(report["evaluation-comments-2024-26.csv"][2])
        self.assertEqual(before, self.snapshot())

    def test_same_text_from_another_respondent_stays_separate(self):
        rows = read_rows(FIXTURES / "evaluation-comments-2024-26.csv")
        other = dict(rows[0], background_in_subject="None")
        self.run_import(write_csv(self.exports / "c.csv", imp.CM_HEADER, [other]))
        self.assertEqual(len(read_rows(self.data / "evaluation-comments-2024-26.csv")), len(rows) + 1)


class Refusals(ImportTestCase):
    def test_sensitive_column_is_refused_and_nothing_written(self):
        before = self.snapshot()
        bad = write_csv(self.exports / "x.csv", [*imp.CAT_HEADER, "student_gpa"], [])
        with self.assertRaises(imp.ImportErrorForUser):
            self.run_import(bad)
        self.assertEqual(before, self.snapshot())

    def test_unknown_file_is_refused(self):
        with self.assertRaises(imp.ImportErrorForUser):
            self.run_import(write_csv(self.exports / "x.csv", ["a", "b"], []))

    def test_ats_guide_needs_a_year(self):
        rows = read_rows(FIXTURES / "ats-courses-2024-25.csv")
        with self.assertRaises(imp.ImportErrorForUser):
            self.run_import(write_csv(self.exports / "ats.csv", imp.ATS_HEADER, rows))
        self.run_import(write_csv(self.exports / "mygsb-ats-guide-2025-26.csv", imp.ATS_HEADER, rows))
        self.assertTrue((self.data / "ats-courses-2025-26.csv").exists())


class RoundsAndCatalog(ImportTestCase):
    def test_rounds_update_in_place_and_append_new(self):
        rows = read_rows(FIXTURES / "elective-rounds-closed-2025-26.csv")
        changed = dict(rows[1], rounds_closed="3")
        new = dict(rows[0], registration_round="Super Round 2026-27")
        self.run_import(write_csv(self.exports / "r.csv", imp.ROUNDS_HEADER, [new, changed]))
        out = read_rows(self.data / "elective-rounds-closed-2025-26.csv")
        self.assertEqual(out[:3], [rows[0], changed, rows[2]])
        self.assertEqual(out[3], new)


class Carta(ImportTestCase):
    def test_course_history_is_replaced_as_a_block(self):
        rows = read_rows(FIXTURES / "ats-carta-ratings-by-term.csv")
        art = [r for r in rows if r["course_code"] == "ARTSTUDI 140"]
        extra = dict(art[0], term="Autumn 2017-2018", avg_rating="4.4", num_ratings="8")
        new_course = dict(rows[0], course_code="AA 100")
        self.run_import(write_csv(self.exports / "r.csv", imp.CARTA_RATINGS_HEADER, [*art, extra, new_course]))
        out = read_rows(self.data / "ats-carta-ratings-by-term.csv")
        self.assertEqual(out[0], new_course)  # sorted in before AA 160
        self.assertEqual([r for r in out if r["course_code"] == "AA 160"],
                         [r for r in rows if r["course_code"] == "AA 160"])
        self.assertEqual([r for r in out if r["course_code"] == "ARTSTUDI 140"], [*art, extra])  # repeats kept

    def test_reviews_are_cleaned_and_repeats_kept(self):
        rows = read_rows(FIXTURES / "ats-carta-reviews.csv")
        export = [dict(r) for r in rows] + [dict(rows[0], review="  Fun   class \n"), dict(rows[0], review="   ")]
        self.run_import(write_csv(self.exports / "v.csv", imp.CARTA_REVIEWS_HEADER, export))
        out = read_rows(self.data / "ats-carta-reviews.csv")
        self.assertEqual(out, rows + [dict(rows[0], review="Fun class")])

    def test_summary_instructors_are_collapsed(self):
        row = read_rows(FIXTURES / "ats-carta.csv")[0]
        names = "; ".join(["A One", "B Two", "A One"] + [f"Staff {i}" for i in range(6)])
        self.run_import(write_csv(self.exports / "s.csv", imp.CARTA_SUMMARY_HEADER,
                                  [dict(row, latest_term_instructors="A One; B Two; A One")]))
        out = read_rows(self.data / "ats-carta.csv")
        self.assertEqual(out[0]["latest_term_instructors"], "A One; B Two")
        self.run_import(write_csv(self.exports / "s2.csv", imp.CARTA_SUMMARY_HEADER,
                                  [dict(row, latest_term_instructors=names)]))
        out = read_rows(self.data / "ats-carta.csv")
        self.assertEqual(out[0]["latest_term_instructors"], "A One; B Two; and course staff")


class Syllabi(ImportTestCase):
    def test_merge_by_url(self):
        updated = dict(SYLLABI[0], text="Sample syllabus A, new version.", pages=3, sections=[
            SYLLABI[0]["sections"][0],
            {"code": "TEST 101", "year": "2027-2028", "quarter": "Winter", "section": "01", "instructors": "A Example"}])
        new = {"url": "https://example.test/syllabus-c", "pages": 1, "text": "Sample C.", "sections": []}
        export = self.exports / "syllabi.json"
        export.write_text(json.dumps([updated, new]), encoding="utf-8")
        self.run_import(export)
        out = json.loads((self.data / "raw" / "syllabi-2025-27.json").read_text(encoding="utf-8"))
        self.assertEqual([s["url"] for s in out], [SYLLABI[0]["url"], SYLLABI[1]["url"], new["url"]])
        self.assertEqual(out[0]["text"], updated["text"])
        self.assertEqual(len(out[0]["sections"]), 2)
        before = self.snapshot()
        self.run_import(export)
        self.assertEqual(before, self.snapshot())

    def test_empty_text_keeps_the_old_copy(self):
        export = self.exports / "syllabi.json"
        export.write_text(json.dumps([dict(SYLLABI[1], text="  ", pages=0)]), encoding="utf-8")
        before = self.snapshot()
        self.run_import(export)
        self.assertEqual(before, self.snapshot())


class FormulaGuard(ImportTestCase):
    """The collectors prefix formula-like cells with an apostrophe. The import takes it off again."""

    def test_unguard(self):
        cases = {
            "'=HYPERLINK(\"x\")": '=HYPERLINK("x")',
            "'+1": "+1",
            "'-3.5": "-3.5",
            "'@SUM(A1)": "@SUM(A1)",
            "'\tTabbed": "\tTabbed",
            "''=kept one": "'=kept one",
            "'plain apostrophe": "'plain apostrophe",
            "Great class": "Great class",
            "": "",
        }
        for cell, original in cases.items():
            self.assertEqual(imp.unguard(cell), original, cell)

    def test_guarded_export_is_stored_unchanged(self):
        rows = read_rows(FIXTURES / "ats-carta-reviews.csv")
        guarded = [dict(rows[0], review="'=HYPERLINK(\"https://example.test\")"),
                   dict(rows[0], review="'- Loved it, light workload")]
        self.run_import(write_csv(self.exports / "carta-ats-reviews.csv", imp.CARTA_REVIEWS_HEADER, guarded))
        out = [r["review"] for r in read_rows(self.data / "ats-carta-reviews.csv") if r["course_code"] == rows[0]["course_code"]]
        self.assertEqual(out, ['=HYPERLINK("https://example.test")', "- Loved it, light workload"])


class RemovingExports(ImportTestCase):
    def export(self, name="mygsb-catalog.csv"):
        return write_csv(self.exports / name, imp.CAT_HEADER, [
            dict(read_rows(FIXTURES / "mygsb-catalog-2024-27.csv")[0], academic_year="2027-2028")])

    def run_main(self, *args):
        cmd = [sys.executable, str(HERE.parent / "import_browser_exports.py"), "--from", str(self.exports),
               "--data", str(self.data), *args]
        return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout

    def test_exports_are_deleted_after_import_by_default(self):
        export = self.export()
        out = self.run_main()
        self.assertFalse(export.exists())
        self.assertIn("Deleted 1 export file.", out)

    def test_keep_and_dry_run_keep_the_files(self):
        export = self.export()
        self.run_main("--dry-run")
        self.assertTrue(export.exists())
        self.run_main("--keep")
        self.assertTrue(export.exists())

    def test_files_inside_the_repo_are_never_deleted(self):
        outside = self.export()
        inside = self.tmp / "repo" / "fixture.csv"
        inside.parent.mkdir()
        inside.write_text("x", encoding="utf-8")
        removed, kept = imp.remove_exports([outside, inside], repo=self.tmp / "repo")
        self.assertEqual((removed, kept), ([outside.resolve()], [inside.resolve()]))
        self.assertFalse(outside.exists())
        self.assertTrue(inside.exists())


if __name__ == "__main__":
    unittest.main()
