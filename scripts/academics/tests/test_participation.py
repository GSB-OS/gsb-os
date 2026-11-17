"""The registrar spells participation many ways in grading breakdowns."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_app_data import PARTICIPATION, parse_percent  # noqa: E402


class ParticipationTest(unittest.TestCase):
    def test_every_spelling_in_sections_csv(self):
        cases = {
            "Final40% Midtrm30% Particpatn10% Quiz10% Assign10%": 10,
            "Partcipation 65% Projects/Papers 35%": 65,
            "Midterm 15% Part 15% Projects/Papers 45% Other 25%": 15,
            "Participat'n 10% Final 40%": 10,
            "Participation 20%": 20,
            "Particip 25% Final 30%": 25,
        }
        for text, pct in cases.items():
            with self.subTest(text=text):
                self.assertEqual(parse_percent(text, PARTICIPATION), pct)

    def test_papers_and_projects_are_not_participation(self):
        self.assertIsNone(parse_percent("Projects/Papers 35% Paper 10% Proj 5%", PARTICIPATION))
        self.assertIsNone(parse_percent("", PARTICIPATION))


if __name__ == "__main__":
    unittest.main()
