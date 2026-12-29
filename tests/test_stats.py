import unittest
from datetime import date, timedelta

from garmin_wrapped_app.stats import longest_streak, summarise


def day(when, steps=None, goal=None, resting=None):
    return {"calendarDate": when, "movement": {"steps": {"value": steps, "goal": goal, "distanceInMeters": 100}},
            "heartRate": {"restingValue": resting}}


def activity(when, duration, sport="running", **extra):
    return {"startTimeLocal": f"{when} 07:00:00", "duration": duration, "activityType": {"typeKey": sport}, **extra}


class StatsTest(unittest.TestCase):
    def test_empty_year(self):
        s = summarise(2025, date(2026, 1, 5), [], [], [])
        self.assertEqual([s["steps"], s["activities"], s["sleep"], s["heart"]], [None] * 4)
        self.assertFalse(s["partial"])

    def test_nulls_everywhere(self):
        s = summarise(2025, date(2026, 1, 5), [{"calendarDate": None}, {"calendarDate": "2025-01-01", "movement": None}],
                      [{"startTimeLocal": None}, {"startTimeLocal": "2025-02-01 01:00:00", "activityType": None}],
                      [{"calendarDate": "2025-01-01", "sleepTimeSeconds": None}])
        self.assertIsNone(s["steps"])
        self.assertIsNone(s["sleep"])
        self.assertEqual(s["activities"]["sports"][0]["sport"], "Other")

    def test_calendar_length(self):
        records = [day("2024-02-29", 10)]
        self.assertEqual(len(summarise(2024, date(2025, 1, 1), records, [], [])["steps"]["daily"]), 366)
        partial = summarise(2024, date(2024, 3, 1), records, [], [])
        self.assertTrue(partial["partial"])
        self.assertEqual(len(partial["steps"]["daily"]), 61)
        self.assertFalse(summarise(2024, date(2024, 12, 31), records, [], [])["partial"])

    def test_steps(self):
        s = summarise(2025, date(2026, 1, 1), [
            day("2025-01-01", 100, 100), day("2025-01-02", 300, 100), day("2025-01-03", 50, 100),
            day("2025-01-04"), day("2024-12-31", 9999, 1)], [], [])["steps"]
        self.assertEqual((s["total"], s["average"], s["distance"], s["goal_days"]), (450, 150, 300, 2))
        self.assertEqual(s["best"], {"date": "2025-01-02", "steps": 300})
        self.assertEqual(s["goal_streak"]["days"], 2)

    def test_activities(self):
        s = summarise(2025, date(2026, 1, 1), [], [
            activity("2025-01-06", 100, distance=5), activity("2025-01-06", 50, "road_biking"),
            activity("2025-01-07", 500, activityName=" Long one "), activity("2026-01-01", 9999)], [])["activities"]
        self.assertEqual((s["count"], s["active_days"], s["duration"], s["distance"]), (3, 2, 650, 5))
        self.assertEqual([x["sport"] for x in s["sports"]], ["Running", "Road biking"])
        self.assertEqual((s["longest"]["name"], s["longest"]["date"]), ("Long one", "2025-01-07"))
        self.assertEqual(s["weekdays"][:2], [150, 500])

    def test_best_night_prefers_score(self):
        nights = [{"calendarDate": "2025-01-01", "sleepTimeSeconds": 30000, "sleepScores": {"overall": {"value": 70}}},
                  {"calendarDate": "2025-01-02", "sleepTimeSeconds": 27000, "sleepScores": {"overall": {"value": 90}}}]
        self.assertEqual(summarise(2025, date(2026, 1, 1), [], [], nights)["sleep"]["best"]["date"], "2025-01-02")
        for night in nights:
            del night["sleepScores"]
        self.assertEqual(summarise(2025, date(2026, 1, 1), [], [], nights)["sleep"]["best"]["date"], "2025-01-01")

    def test_heart_months(self):
        h = summarise(2025, date(2026, 1, 1), [day("2025-01-01", resting=50), day("2025-01-02", resting=52),
                                               day("2025-03-01", resting=60)], [], [])["heart"]
        self.assertEqual(h["months"][:3], [51, None, 60])
        self.assertEqual((h["average"], h["lowest"]), (54, 50))

    def test_streaks(self):
        self.assertIsNone(longest_streak([]))
        d = date(2024, 2, 28)
        run = [d, d + timedelta(1), d + timedelta(2)]
        self.assertEqual(longest_streak(run + [d + timedelta(9)]), {"days": 3, "start": "2024-02-28", "end": "2024-03-01"})
