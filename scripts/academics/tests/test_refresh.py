"""Tests for the "which summaries are missing or out of date" checks in refresh.py."""

import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import refresh  # noqa: E402

FIXTURES = HERE / "fixtures"
REPO_DATA = HERE.parents[2] / "data" / "academics"


class StaleSummaries(unittest.TestCase):
    def setUp(self):
        self.data = Path(tempfile.mkdtemp())
        shutil.copy(FIXTURES / "evaluation-comments-2024-26.csv", self.data)
        (self.data / "insights").mkdir()
        (self.data / "syllabi").mkdir()
        (self.data / "raw").mkdir()

    def tearDown(self):
        shutil.rmtree(self.data)

    def insight(self, slug, comments, terms, **extra):
        meta = {"comments": comments, "terms": terms, **extra}
        (self.data / "insights" / f"{slug}.json").write_text(json.dumps({"_meta": meta}))

    def test_comment_summaries(self):
        # Fixture: ACCT 212 has 2 comments (Spring 2024-2025), ACCT 220 has 3 over two terms.
        self.insight("acct-212", 2, ["Spring 2024-2025"])
        self.insight("acct-220", 2, ["Spring 2024-2025"])
        self.assertEqual(refresh.comment_summary_status(self.data), {"ACCT 220": "changed"})
        self.insight("acct-212", 2, ["Spring 2024-2025"], sample=True)
        self.assertEqual(refresh.comment_summary_status(self.data)["ACCT 212"], "new")
        (self.data / "insights" / "acct-220.json").unlink()
        self.assertEqual(refresh.comment_summary_status(self.data)["ACCT 220"], "new")

    def test_syllabus_facts(self):
        url = "https://mygsb.stanford.edu/documents/d/mygsb/test-101-syllabus"
        raw = [{"url": url, "pages": 4, "text": "Sample.", "sections": [
            {"code": "TEST 101", "year": "2026-2027", "quarter": "Winter", "section": "01", "instructors": "A Example"}]}]
        (self.data / "raw" / "syllabi-2025-27.json").write_text(json.dumps(raw))
        self.assertEqual(refresh.syllabus_summary_status(self.data), {"TEST 101": "new"})
        meta = {"source": "MyGSB /documents/d/mygsb/test-101-syllabus", "term": "Winter 2026-2027", "pages": 4}
        (self.data / "syllabi" / "test-101.json").write_text(json.dumps({"_meta": meta}))
        self.assertEqual(refresh.syllabus_summary_status(self.data), {})
        raw[0]["sections"].append(dict(raw[0]["sections"][0], year="2027-2028"))
        (self.data / "raw" / "syllabi-2025-27.json").write_text(json.dumps(raw))
        self.assertEqual(refresh.syllabus_summary_status(self.data), {"TEST 101": "changed"})


@unittest.skipUnless((REPO_DATA / "insights").exists(), "full data not present")
class CommittedSummariesAreCurrent(unittest.TestCase):
    def test_no_comment_summary_is_out_of_date(self):
        status = refresh.comment_summary_status(REPO_DATA)
        self.assertEqual([c for c, v in status.items() if v == "changed"], [])


if __name__ == "__main__":
    unittest.main()
