import unittest
from datetime import date, timedelta

from garmin_wrapped_app.stats import summarise
from garmin_wrapped_app.verdict import TYPES


def year(steps=0, every=0, hours=1.0, sport="running", at=12, weekday=None, sleep=0.0):
    days = [date(2025, 1, 1) + timedelta(n) for n in range(365)]
    active = [d for i, d in enumerate(days) if every and i % every == 0 and (weekday is None or d.weekday() in weekday)]
    return summarise(
        2025, date(2026, 1, 1),
        [{"calendarDate": str(d), "movement": {"steps": {"value": steps, "goal": 10000}}} for d in days],
        [{"startTimeLocal": f"{d} {at:02}:00:00", "duration": hours * 3600, "activityType": {"typeKey": sport}} for d in active],
        [{"calendarDate": str(d), "sleepTimeSeconds": sleep * 3600} for d in days],
    )


class VerdictTest(unittest.TestCase):
    def kind(self, **habits):
        return year(**habits)["type"]["name"]

    def test_types(self):
        self.assertEqual(self.kind(every=3, at=5), "Dawn Patrol")
        self.assertEqual(self.kind(every=3, at=21), "Night Shift")
        self.assertEqual(self.kind(every=1, weekday=(5, 6)), "Weekend Warrior")
        self.assertEqual(self.kind(every=5, hours=3.5), "Long Hauler")
        self.assertEqual(self.kind(steps=9900), "Step Accountant")
        self.assertEqual(self.kind(steps=3000, sleep=8), "Deluxe Sleeper")
        self.assertEqual(self.kind(steps=11000, sleep=8), "Streak Guardian")

    def test_every_type_has_evidence_and_a_line(self):
        for habits in ({"every": 3}, {"steps": 100}, {"sleep": 7}):
            result = year(**habits)["type"]
            self.assertTrue(result["evidence"])
            self.assertIn(result["name"], TYPES)
            self.assertNotEqual(result["name"], result["second"])

    def test_grades_order_sensibly(self):
        good = year(steps=12000, every=2, sleep=7.8)["grade"]
        poor = year(steps=1500, every=60, sleep=4.5)["grade"]
        self.assertIn(good["letter"][0], "AB")
        self.assertEqual(poor["letter"], "D")
        self.assertEqual([x["name"] for x in good["subjects"]], ["Movement", "Consistency", "Variety", "Rest"])

    def test_no_data_means_no_verdict(self):
        empty = year()
        self.assertIsNone(empty["grade"])
        self.assertIsNone(empty["type"])
