"""The black box: an entirely arbitrary grade and a Garmin user stereotype.

Pure functions of the summary from stats.py. None of this is health advice.
If you'd rather keep the mystery, stop reading here.
"""

from __future__ import annotations

import math

LETTERS = [(.93, "A+"), (.86, "A"), (.80, "A-"), (.73, "B+"), (.66, "B"), (.60, "B-"),
           (.52, "C+"), (.44, "C"), (.36, "C-"), (0, "D")]
REMARKS = {
    "A": "Your watch is proud. And tired.",
    "B": "Solid work. The watch has notes.",
    "C": "Shows potential. Mostly on weekends.",
    "D": "The watch would like a word.",
}
TYPES = {
    "Weekend Warrior": "Monday to Friday is just a very long taper.",
    "Dawn Patrol": "Finished before anyone could ask what you were doing.",
    "Night Shift": "Owns more reflective gear than regular clothes.",
    "Streak Guardian": "Would walk laps of the kitchen at 11:50 pm. Probably has.",
    "Loyal Purist": "The watch has a hundred sport modes. You found one.",
    "Mode Collector": "If there's an activity profile for it, you've recorded it.",
    "Long Hauler": "Your idea of a quick one alarms other people.",
    "Step Accountant": "Doesn't exercise. Just happens to walk absurdly far.",
    "Volume Merchant": "Rest day is a setting you've never looked for.",
    "Rep Miscounter": "Spends every rest period correcting the rep count.",
    "Deluxe Sleeper": "Bought a sports watch. Uses it as a mattress critic.",
    "Suspiciously Normal": "Every trait came back average. We're looking into it.",
}


def judge(summary: dict) -> dict:
    return {"grade": grade(summary), "type": stereotype(summary)}


def grade(s: dict) -> dict | None:
    steps, act, sleep = s["steps"], s["activities"], s["sleep"]
    subjects = []
    if steps or act:
        parts = []
        if steps:
            parts.append(_clamp(steps["average"] / 10500))
        if act:
            parts.append(_clamp(_weekly_hours(act) / 5))
        subjects.append(("Movement", _mean(parts)))
        parts = []
        if steps and steps["goal_days"]:
            parts.append(_clamp(steps["goal_days"] / len(steps["daily"]) / .65))
        if act:
            parts.append(_clamp(act["active_days"] / len(act["daily"]) / .5))
        if parts:
            subjects.append(("Consistency", _mean(parts)))
    if act:
        subjects.append(("Variety", _clamp(_effective_sports(act) / 3.5)))
    if sleep:
        hours = [x / 3600 for x in sleep["daily"] if x]
        average = _mean(hours)
        spread = math.sqrt(_mean([(h - average) ** 2 for h in hours]))
        subjects.append(("Rest", .7 * _clamp(1 - (7.5 - average) / 3) + .3 * _clamp(1 - (spread - .6) / 1.6)))
    if not subjects:
        return None
    letter = _letter(_mean([score for _, score in subjects]))
    return {
        "letter": letter,
        "remark": REMARKS[letter[0]],
        "subjects": [{"name": name, "letter": _letter(score)} for name, score in subjects],
    }


def stereotype(s: dict) -> dict | None:
    steps, act, sleep = s["steps"], s["activities"], s["sleep"]
    if not (steps or act or sleep):
        return None
    scores = {"Suspiciously Normal": (.4, ["No trait stood out", "We checked twice", "Nobody is this balanced"])}
    weekly = _weekly_hours(act) if act else 0
    if act:
        count, total = act["count"], act["duration"] or 1
        weekend, best = sum(act["weekdays"][5:]) / total, act["sports"][0]
        top, sports = best["duration"] / total, len(act["sports"])
        strength = sum(x["duration"] for x in act["sports"] if "strength" in x["sport"].lower()) / total
        minutes, streak = total / count / 60, act["streak"]["days"]
        trust = _clamp(count / 12)  # A handful of activities doesn't prove a habit.
        early, late = act["early"] / count, act["late"] / count
        scores.update({
            "Weekend Warrior": (trust * (weekend - 2 / 7) / .35, [f"{_percent(weekend)} of activity time was on weekends"]),
            "Dawn Patrol": (trust * early / .5, [f"{_percent(early)} of activities started before 7 am"]),
            "Night Shift": (trust * late / .4, [f"{_percent(late)} of activities started after 8 pm"]),
            "Loyal Purist": (trust * (top - .6) / .38, [f"{_percent(top)} of activity time was {best['sport'].lower()}"]),
            "Mode Collector": (trust * (sports - 3) / 7, [f"{sports} different sports recorded"]),
            "Long Hauler": (trust * (minutes - 55) / 70, [f"The average activity lasted {round(minutes)} minutes"]),
            "Volume Merchant": ((weekly - 3) / 6, [f"{weekly:.1f} hours of activity a week"]),
            "Rep Miscounter": (trust * strength / .65, [f"{_percent(strength)} of activity time was strength training"]),
            "Streak Guardian": (streak / 25, [f"{streak} days in a row with an activity"]),
        })
    if steps:
        scores["Step Accountant"] = (
            _clamp((steps["average"] - 5000) / 6000) * _clamp(1 - weekly / 3),
            [f"{steps['average']:,} steps on an average day"],
        )
        goal, share = steps["goal_streak"], steps["goal_days"] / len(steps["daily"])
        if goal and max(goal["days"] / 45, (share - .5) / .45) > scores.get("Streak Guardian", (0,))[0]:
            scores["Streak Guardian"] = (
                max(goal["days"] / 45, (share - .5) / .45), [f"Hit the step goal {goal['days']} days in a row"])
    if sleep:
        scores["Deluxe Sleeper"] = (
            _clamp(1 - weekly / 1.5) * sleep["nights"] / len(sleep["daily"]),
            [f"{sleep['nights']} nights of sleep tracked"],
        )
    ranked = sorted(scores, key=lambda name: scores[name][0], reverse=True)
    name, second = ranked[0], ranked[1]
    evidence = list(scores[name][1])
    evidence += [fact for other in ranked[1:] for fact in scores[other][1] if other != "Suspiciously Normal"]
    return {
        "name": name,
        "line": TYPES[name],
        "second": second,
        "evidence": evidence[:3],
        "traits": [round(_clamp(scores.get(t, (0,))[0]), 2) for t in TYPES if t != "Suspiciously Normal"],
        "all": list(TYPES),
    }


def _weekly_hours(act: dict) -> float:
    return act["duration"] / 3600 / max(len(act["daily"]) / 7, 1)


def _effective_sports(act: dict) -> float:
    """1 if one sport takes all the time, N if N sports share it evenly."""
    total = act["duration"]
    shares = [x["duration"] / total for x in act["sports"] if total and x["duration"]]
    return math.exp(-sum(p * math.log(p) for p in shares))


def _letter(score: float) -> str:
    return next(letter for floor, letter in LETTERS if score >= floor)


def _clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


def _mean(values: list) -> float:
    return sum(values) / len(values)


def _percent(x: float) -> str:
    return f"{round(x * 100)}%"
