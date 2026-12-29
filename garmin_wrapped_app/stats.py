"""Turn raw Garmin records into the summary the cards are drawn from.

Pure functions: no network, no files, no clock. Distances are metres and
durations are seconds; the browser converts them for display.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, timedelta

from .verdict import judge


def summarise(year: int, today: date, daily: list, activities: list, sleep: list) -> dict:
    start, end = date(year, 1, 1), min(date(year, 12, 31), today)
    days = _by_date(daily, start, end)
    nights = _by_date(sleep, start, end)
    workouts = []
    for activity in activities:
        day = _date(activity.get("startTimeLocal"))
        if day and start <= day <= end:
            workouts.append((day, activity))
    workouts.sort(key=lambda item: item[0])

    calendar = [start + timedelta(days=n) for n in range((end - start).days + 1)]
    summary = {
        "year": year,
        "end": end.isoformat(),
        "partial": end < date(year, 12, 31),
        "steps": _steps(days, calendar),
        "activities": _activities(workouts, calendar),
        "sleep": _sleep(nights, calendar),
        "heart": _heart(days),
    }
    return {**summary, **judge(summary)}


def _steps(days: dict, calendar: list):
    steps, distance, goals_met = {}, 0.0, set()
    for day, record in days.items():
        moved = _get(record, "movement", "steps") or {}
        count = _number(moved.get("value"))
        if not count:
            continue
        steps[day] = int(count)
        distance += _number(moved.get("distanceInMeters")) or 0
        goal = _number(moved.get("goal"))
        if goal and count >= goal:
            goals_met.add(day)
    if not steps:
        return None
    best = max(steps, key=steps.get)
    months = [0] * 12
    for day, count in steps.items():
        months[day.month - 1] += count
    return {
        "total": sum(steps.values()),
        "distance": distance,
        "average": round(sum(steps.values()) / len(steps)),
        "best": {"date": best.isoformat(), "steps": steps[best]},
        "goal_days": len(goals_met),
        "goal_streak": longest_streak(goals_met),
        "months": months,
        "daily": [steps.get(day, 0) for day in calendar],
    }


def _activities(workouts: list, calendar: list):
    if not workouts:
        return None
    sports = defaultdict(lambda: {"count": 0, "duration": 0.0, "distance": 0.0})
    per_day, months, weekdays = defaultdict(float), [0.0] * 12, [0.0] * 7
    totals = {"duration": 0.0, "distance": 0.0, "elevation": 0.0}
    for day, activity in workouts:
        duration = _number(activity.get("duration")) or 0
        distance = _number(activity.get("distance")) or 0
        sport = sports[_sport(activity)]
        sport["count"] += 1
        sport["duration"] += duration
        sport["distance"] += distance
        totals["duration"] += duration
        totals["distance"] += distance
        totals["elevation"] += _number(activity.get("elevationGain")) or 0
        per_day[day] += duration
        months[day.month - 1] += duration
        weekdays[day.weekday()] += duration

    hours = [_hour(activity.get("startTimeLocal")) for _, activity in workouts]
    longest_day, longest = max(workouts, key=lambda item: _number(item[1].get("duration")) or 0)
    ranked = sorted(sports.items(), key=lambda item: item[1]["duration"], reverse=True)
    return {
        "count": len(workouts),
        **totals,
        "active_days": len(per_day),
        "streak": longest_streak(per_day),
        "weekly": sum(per_day.values()) / max(len(calendar) / 7, 1),
        "early": sum(1 for h in hours if h is not None and 3 <= h < 7),
        "late": sum(1 for h in hours if h is not None and (h >= 20 or h < 3)),
        "sports": [{"sport": name, **values} for name, values in ranked],
        "longest": {
            "date": longest_day.isoformat(),
            "sport": _sport(longest),
            "duration": _number(longest.get("duration")) or 0,
            "distance": _number(longest.get("distance")) or 0,
            "elevation": _number(longest.get("elevationGain")) or 0,
            "name": _text(longest.get("activityName")),
            "location": _text(longest.get("locationName")),
        },
        "months": months,
        "weekdays": weekdays,
        "daily": [per_day.get(day, 0) for day in calendar],
    }


def _sleep(nights: dict, calendar: list):
    slept = {}
    for day, record in nights.items():
        seconds = _number(record.get("sleepTimeSeconds"))
        if seconds:
            slept[day] = seconds
    if not slept:
        return None
    scores = {day: _number(_get(nights[day], "sleepScores", "overall", "value")) for day in slept}
    # Rank by Garmin's score where there is one, then by length.
    best = max(slept, key=lambda day: (scores[day] or 0, slept[day]))
    return {
        "nights": len(slept),
        "total": sum(slept.values()),
        "average": sum(slept.values()) / len(slept),
        "best": {"date": best.isoformat(), "duration": slept[best], "score": scores[best]},
        "daily": [slept.get(day, 0) for day in calendar],
    }


def _heart(days: dict):
    months, values = defaultdict(list), []
    for day, record in days.items():
        resting = _number(_get(record, "heartRate", "restingValue"))
        if resting:
            values.append(resting)
            months[day.month].append(resting)
    if not values:
        return None
    return {
        "average": round(sum(values) / len(values)),
        "lowest": round(min(values)),
        "months": [round(sum(months[m]) / len(months[m]), 1) if m in months else None for m in range(1, 13)],
    }


def longest_streak(days) -> dict | None:
    """Longest run of consecutive dates; the earliest one wins a tie."""
    best, start, previous = None, None, None
    for day in sorted(days):
        if previous is None or day - previous != timedelta(days=1):
            start = day
        previous = day
        length = (day - start).days + 1
        if best is None or length > best["days"]:
            best = {"days": length, "start": start.isoformat(), "end": day.isoformat()}
    return best


def _by_date(records: list, start: date, end: date) -> dict:
    result = {}
    for record in records:
        day = _date(record.get("calendarDate"))
        if day and start <= day <= end:
            result[day] = record
    return result


def _date(value) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _hour(value) -> int | None:
    try:
        return int(str(value)[11:13])
    except ValueError:
        return None


def _get(record, *keys):
    for key in keys:
        if not isinstance(record, dict):
            return None
        record = record.get(key)
    return record


def _number(value) -> float | None:
    ok = isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    return value if ok else None


def _text(value) -> str | None:
    return value.strip() or None if isinstance(value, str) else None


def _sport(activity: dict) -> str:
    key = _text(_get(activity, "activityType", "typeKey")) or "other"
    return key.replace("_", " ").capitalize()
