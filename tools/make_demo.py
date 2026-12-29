"""Regenerate garmin_wrapped_app/web/demo.json from made-up data."""

import json
import math
import random
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from garmin_wrapped_app.stats import summarise  # noqa: E402

YEAR = 2025
SPORTS = [  # type key, weight, metres per second, minutes
    ("running", 9, 2.9, 48), ("road_biking", 4, 7.6, 95), ("strength_training", 4, 0, 45),
    ("trail_running", 2, 2.2, 80), ("lap_swimming", 2, 0.7, 40), ("hiking", 1, 1.1, 170),
]


PEOPLE = [  # name, seed, daily steps, chance of an activity, sport weights, start hours, sleep, resting heart rate
    ("Robin", 7, 7800, 0.34, None, [6, 6, 7, 8, 12, 18, 20], 7.2, 56),
    ("Sasha", 22, 8600, 0.34, [3, 8, 1, 1, 0, 3], [12, 17, 18, 20, 21, 21], 7.7, 53),
]


def person(seed, base, chance, weights, hours, rest, pulse):
    rng = random.Random(seed)
    daily, activities, sleep = [], [], []
    for n in range(365):
        day = date(YEAR, 1, 1) + timedelta(days=n)
        season = 0.5 - 0.5 * math.cos(2 * math.pi * (n + 10) / 365)
        weekend = day.weekday() >= 5
        steps = int(rng.gauss(base + 3600 * season + 1800 * weekend, 2100))
        if rng.random() < chance + 0.25 * season + 0.15 * weekend:
            key, _, speed, minutes = rng.choices(SPORTS, weights or [s[1] for s in SPORTS])[0]
            seconds = max(900, rng.gauss(minutes, minutes / 4) * 60 * (1.35 if weekend else 1))
            steps += 5200 if "running" in key or key == "hiking" else 0
            activities.append({
                "activityId": n, "activityName": "Morning " + key.replace("_", " "),
                "locationName": "Exampleville", "startTimeLocal": f"{day} {rng.choice(hours):02}:30:00",
                "activityType": {"typeKey": key}, "duration": seconds, "distance": seconds * speed,
                "elevationGain": seconds * speed * {"trail_running": 0.03, "hiking": 0.06}.get(key, 0.007),
            })
        steps = max(steps, 1800)
        daily.append({
            "calendarDate": str(day),
            "movement": {"steps": {"value": steps, "goal": 9000, "distanceInMeters": steps * 0.78}},
            "heartRate": {"restingValue": round(pulse - 6 * n / 365 + rng.gauss(0, 1.5))},
        })
        asleep = max(4.2, min(9.8, rng.gauss(rest + 0.6 * weekend, 0.75))) * 3600
        sleep.append({
            "calendarDate": str(day), "sleepTimeSeconds": round(asleep),
            "sleepScores": {"overall": {"value": min(98, round(asleep / 3600 * 10 + rng.gauss(8, 5)))}},
        })
    return summarise(YEAR, date(YEAR, 12, 31), daily, activities, sleep)


def main():
    stories = [{"name": name, "summary": person(*habits)} for name, *habits in PEOPLE]
    out = ROOT / "garmin_wrapped_app" / "web" / "demo.json"
    out.write_text(json.dumps({"stories": stories}, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
