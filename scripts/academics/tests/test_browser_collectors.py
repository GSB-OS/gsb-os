"""Checks on the browser collectors in scripts/academics/browser/ (SA-23, SA-39).

They run in a signed-in Stanford tab, so these checks read the files instead of
running them: pdf.js is pinned to a fixed version with an integrity hash, every
IndexedDB database is deleted once the files are saved, and every CSV writer
neutralizes spreadsheet formulas. When Node is installed, each collector's own
CSV cell function also runs on sample values, and the import must give back the
original text.

Run from the repo root:
  python3 -m unittest discover -s scripts/academics/tests -v
"""

import csv
import io
import json
import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import import_browser_exports as imp  # noqa: E402

BROWSER = HERE.parent / "browser"
COLLECTORS = sorted(BROWSER.glob("*.js"))
CSV_WRITERS = [p for p in COLLECTORS if "const esc = " in p.read_text(encoding="utf-8")]
PDFJS_USERS = [p for p in COLLECTORS if "pdfjs" in p.read_text(encoding="utf-8")]
INDEXEDDB_USERS = [p for p in COLLECTORS if "indexedDB.open(" in p.read_text(encoding="utf-8")]

SAMPLES = ['=HYPERLINK("https://example.test","x")', "+1 555", "-3.5", "@SUM(A1)", "\tTabbed", "\rReturn",
           "'=already quoted", "'plain", "Great class, light workload", 'Said "wow"', "Two\nlines", "", "4.5"]


def esc_source(path):
    """The `const esc = ...;` definition from a collector."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"^  const esc = \(v\) => \{\n.*?^  \};\n", text, re.S | re.M)
    if not m:
        raise AssertionError(f"{path.name}: no multi-line esc(v) definition found")
    return m.group(0)


class Collectors(unittest.TestCase):
    def test_the_collectors_were_found(self):
        self.assertEqual({p.name for p in PDFJS_USERS}, {"mygsb-syllabi.js", "mygsb-ats-guide.js"})
        self.assertEqual(len(CSV_WRITERS), 5)
        self.assertEqual(len(INDEXEDDB_USERS), 5)

    def test_pdfjs_is_pinned_hash_checked_and_runs_without_eval(self):
        for path in PDFJS_USERS:
            text = path.read_text(encoding="utf-8")
            urls = re.findall(r"url: '(https://[^']+)'", text)
            hashes = re.findall(r"integrity: '(sha384-[A-Za-z0-9+/]{64})'", text)
            self.assertEqual(len(urls), 2, path.name)
            self.assertEqual(len(hashes), 2, path.name)
            for url in urls:
                version = re.search(r"/pdf\.js/(\d+)\.(\d+)\.(\d+)/", url)
                self.assertIsNotNone(version, url)
                self.assertGreaterEqual(tuple(map(int, version.groups())), (4, 2, 67), url)  # CVE-2024-4367
            self.assertIn("fetch(url, { integrity", text, path.name)
            self.assertNotRegex(text, r"import\(PDFJS", path.name)
            self.assertIn("isEvalSupported: false", text, path.name)

    def test_saved_progress_is_deleted_after_saving(self):
        for path in INDEXEDDB_USERS:
            text = path.read_text(encoding="utf-8")
            self.assertIn("indexedDB.deleteDatabase('gsbos_' + NAME)", text, path.name)
            self.assertIn("panel.whenAllSaved(clearSaved)", text, path.name)
            self.assertIn("panel.button('Clear saved data', clearSaved)", text, path.name)

    def test_every_csv_writer_guards_formulas(self):
        for path in CSV_WRITERS:
            self.assertIn("""if (/^'*[=+\\-@\\t\\r]/.test(v)) v = "'" + v;""", esc_source(path), path.name)

    @unittest.skipUnless(shutil.which("node"), "node not installed")
    def test_collector_cells_import_back_unchanged(self):
        for path in CSV_WRITERS:
            script = esc_source(path) + f"process.stdout.write(JSON.stringify({json.dumps(SAMPLES)}.map(esc)));"
            cells = json.loads(subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True).stdout)
            for cell in cells:
                if cell and cell[0] in "=+-@\t\r":
                    self.fail(f"{path.name}: {cell!r} would run as a formula")
            row = next(csv.reader(io.StringIO(",".join(cells), newline="")))
            self.assertEqual([imp.unguard(c) for c in row], SAMPLES, path.name)


if __name__ == "__main__":
    unittest.main()
