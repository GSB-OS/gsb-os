"""Unit tests for the eval helpers (standard library unittest).

Run from the repo root:
  python3 -m unittest discover -s scripts/academics/evals/tests
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_outputs  # noqa: E402
import eval_golden  # noqa: E402
from common import (longest_shared_run, ngram_index, registrar_term, style_issues,  # noqa: E402
                    summarize_comments, summarize_syllabi, validate, words)

SOURCE = ("The professor is great and the cases are fun. Assignments were three short individual "
          "papers and one longer final paper with no exams at all.")


class CopyingDetector(unittest.TestCase):
    def setUp(self):
        self.grams = ngram_index([SOURCE], 12)

    def test_long_run_is_found_with_its_length(self):
        out = "In short, three short individual papers and one longer final paper with no exams at all."
        self.assertEqual(longest_shared_run(out, self.grams, 12), 14)

    def test_short_overlap_is_ignored(self):
        self.assertEqual(longest_shared_run("The professor is great and the cases are fun.", self.grams, 12), 0)

    def test_case_and_punctuation_do_not_hide_a_copy(self):
        out = "THREE short, individual papers; and one longer FINAL paper with no exams at ALL"
        self.assertEqual(longest_shared_run(out, self.grams, 12), 14)

    def test_runs_never_span_two_source_texts(self):
        grams = ngram_index(["one two three four five six", "seven eight nine ten eleven twelve"], 12)
        self.assertEqual(longest_shared_run("one two three four five six seven eight nine ten eleven twelve",
                                            grams, 12), 0)

    def test_curly_apostrophes_match_straight_ones(self):
        self.assertEqual(words("don’t"), words("don't"))


class SchemaChecker(unittest.TestCase):
    def test_enum_and_missing_keys(self):
        schema = {"type": "object", "additionalProperties": False, "required": ["a", "b"],
                  "properties": {"a": {"type": "string", "enum": ["yes", "no"]}, "b": {"type": ["number", "null"]}}}
        self.assertEqual(validate({"a": "yes", "b": None}, schema), [])
        errors = validate({"a": "maybe", "c": 1}, schema)
        self.assertTrue(any("missing b" in e for e in errors))
        self.assertTrue(any("unexpected key c" in e for e in errors))
        self.assertTrue(any("'maybe'" in e for e in errors))

    def test_booleans_are_not_numbers(self):
        self.assertTrue(validate(True, {"type": "number"}))

    def test_real_schemas_load(self):
        self.assertIn("properties", summarize_comments.SCHEMA["required"])
        self.assertIn("ai_policy", summarize_syllabi.SCHEMA["required"])


class Helpers(unittest.TestCase):
    def test_style(self):
        self.assertEqual(style_issues("Plain words."), [])
        self.assertEqual(style_issues("Great class!"), ["exclamation mark"])
        self.assertEqual(style_issues("Great class \U0001F600"), ["emoji"])

    def test_registrar_term(self):
        self.assertEqual(registrar_term("Winter 2026-2027"), "2026-2027 Winter")
        self.assertIsNone(registrar_term(""))

    def test_registrar_flags_combine_sections(self):
        rows = [{"exams": "No Exam", "grading_breakdown": "", "projects": "1 Group Project/Paper"},
                {"exams": "In-person Final", "grading_breakdown": "", "projects": ""}]
        flags = check_outputs.registrar_flags(rows)
        self.assertEqual(flags["final_exam"], "varies")
        self.assertEqual(flags["midterm"], False)
        self.assertEqual(flags["group"], True)

    def test_golden_match_with_tolerance(self):
        self.assertTrue(eval_golden.matches({"expected": 67, "tolerance": 1}, 66.67))
        self.assertFalse(eval_golden.matches({"expected": 67, "tolerance": 1}, 60))
        self.assertTrue(eval_golden.matches({"expected": None, "tolerance": 0}, None))
        self.assertTrue(eval_golden.matches({"expected": ["no", "unclear"]}, "unclear"))


if __name__ == "__main__":
    unittest.main()
