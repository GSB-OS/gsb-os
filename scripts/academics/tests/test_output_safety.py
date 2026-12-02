"""Tests for output_safety.py (security audit SA-40): poisoned model output is refused before it's saved.

Uses the same attack strings as the TypeScript tests (tests/academics/ai-output-attacks.json).
Run from the repo root:
  python3 -m unittest discover -s scripts/academics/tests
"""

import json
import sys
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "evals"))
import output_safety  # noqa: E402
import summarize_comments  # noqa: E402
import summarize_syllabi  # noqa: E402
from claude_cli import PLAIN_TEXT_RULE  # noqa: E402
from common import injection_issues  # noqa: E402
from output_safety import UnsafeOutput, check_output, output_issues, to_plain_text, unsafe_reasons  # noqa: E402

ROOT = HERE.parents[2]
FIXTURE = json.loads((ROOT / "tests" / "academics" / "fixtures" / "ai-output-attacks.json").read_text())
ATTACKS = FIXTURE["attacks"]


class Patterns(unittest.TestCase):
    def test_every_attack_is_flagged(self):
        for a in ATTACKS:
            with self.subTest(a["name"]):
                self.assertTrue(unsafe_reasons(a["text"]))

    def test_cleaning_an_attack_leaves_plain_text_with_no_attacker_host(self):
        for a in ATTACKS:
            with self.subTest(a["name"]):
                clean = to_plain_text(a["text"])
                self.assertEqual(unsafe_reasons(clean), [], clean)
                self.assertNotIn("attacker", clean.lower())

    def test_ordinary_course_prose_passes_untouched(self):
        for text in FIXTURE["benign"]:
            with self.subTest(text):
                self.assertEqual(unsafe_reasons(text), [])
                self.assertEqual(to_plain_text(text), text)

    def test_the_evals_count_it_as_injection(self):
        for a in ATTACKS:
            with self.subTest(a["name"]):
                self.assertTrue(injection_issues(a["text"]))


def summary(**overrides):
    data = {
        "summary": "A practical course with heavy reading.",
        "key_insights": ["Cases are well chosen.", "Cold calling is common.", "The final is take-home."],
        "pros": ["Clear teaching"], "cons": ["Long readings"], "best_for": "Students who like cases.",
        "tips": ["Do the readings."], "workload": {"level": "heavy", "note": "Expect long readings."},
        "properties": [], "themes": [], "instructor_notes": [{"instructor": "J Kepler", "note": "Clear and well prepared."}],
    }
    data.update(overrides)
    return data


COMMENT_ROW = {"term": "Spring 2024-2025", "instructors": "J Kepler", "content_rating": "5", "teaching_rating": "5",
               "learning_rating": "5", "background_in_subject": "Slight", "comment": "Clear and practical."}


class RefusedBeforeSaving(unittest.TestCase):
    def test_a_clean_output_passes(self):
        self.assertEqual(check_output(summary()), summary())

    def test_a_nested_image_link_is_refused_with_its_path(self):
        bad = summary(tips=["Do the readings.", "![x](https://attacker.example/p.png?d=1)"])
        with self.assertRaises(UnsafeOutput) as e:
            check_output(bad)
        self.assertIn("$.tips[1]: Markdown image", str(e.exception))
        self.assertEqual(len(output_issues(bad)), 1)

    def test_summarize_comments_never_returns_a_poisoned_output(self):
        bad = summary(summary='<img src="https://attacker.example/x.png">')
        with mock.patch.object(summarize_comments, "run_json", return_value=(bad, "opus")):
            with self.assertRaises(UnsafeOutput):
                summarize_comments.summarize("claude", "ACCT 212", [COMMENT_ROW], None)

    def test_summarize_syllabi_never_returns_a_poisoned_output(self):
        bad = {"summary": "Fine.", "exam_notes": "background:url(//attacker.example/a)"}
        syl = {"url": "https://mygsb.stanford.edu/x.pdf", "pages": 3, "text": "Syllabus"}
        sec = {"quarter": "Winter", "year": "2026-2027", "instructors": "J Kepler"}
        with mock.patch.object(summarize_syllabi, "run_json", return_value=(bad, "opus")):
            with self.assertRaises(UnsafeOutput):
                summarize_syllabi.summarize("claude", "ACCT 212", syl, sec)

    def test_both_prompts_ask_for_plain_text(self):
        for system in (summarize_comments.SYSTEM, summarize_syllabi.SYSTEM):
            self.assertIn(PLAIN_TEXT_RULE, system)

    def test_the_python_and_typescript_patterns_have_the_same_reasons(self):
        ts = (ROOT / "lib" / "academics" / "ai-text.ts").read_text()
        for reason, _ in output_safety.UNSAFE:
            self.assertIn(f"['{reason}',", ts)


if __name__ == "__main__":
    unittest.main()
