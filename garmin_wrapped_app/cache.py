"""Optional on-disk copy of fetched data. Only used with --cache.

Lives in garmin-wrapped-cache/ in the folder you run the app from: one plain
JSON file per person and year, holding exactly what Garmin sent, readable by
your user only. That includes names and activity start locations. It never
includes the API key. Delete the folder at any time.
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime
from pathlib import Path

FOLDER_NAME = "garmin-wrapped-cache"


class Cache:
    def __init__(self, folder: Path | None = None):
        self.folder = folder or Path.cwd() / FOLDER_NAME

    def save(self, name: str, year: int, records: list) -> None:
        """Replaces this Garmin account's earlier story for the year, and never anyone else's."""
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        account = _account(records)
        mine = [story_id for story_id, story in self.stories().items() if story["year"] == year and (
            story.get("account") == account if account else story["name"] == name and not story.get("account"))]
        base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "story"
        story_id, number = f"{base}-{year}", 2
        while story_id not in mine and (self.folder / f"{story_id}.json").exists():
            story_id, number = f"{base}-{number}-{year}", number + 1

        temporary = self.folder / f"{story_id}.tmp"
        temporary.unlink(missing_ok=True)
        # Created private from the start, not tightened afterwards.
        with os.fdopen(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as file:
            json.dump({"name": name, "year": year, "account": account,
                       "fetched": datetime.now().isoformat(timespec="minutes"), "records": records}, file)
        os.replace(temporary, self.folder / f"{story_id}.json")
        for old in mine:  # The same account under a previous name.
            if old != story_id:
                self.remove(old)

    def stories(self) -> dict:
        """Every readable story by id (its file name), sorted by person, newest year first."""
        found = {path.stem: _read(path) for path in self.folder.glob("*.json")}
        return dict(sorted(((k, v) for k, v in found.items() if v), key=lambda x: (x[1]["name"].lower(), -x[1]["year"])))

    def remove(self, story_id: str) -> None:
        if story_id in self.stories():  # Never build a path from unchecked input.
            (self.folder / f"{story_id}.json").unlink(missing_ok=True)


def _account(records: list) -> int | None:
    """Garmin's number for the account, which every daily and sleep record carries."""
    for part in records:
        for record in part:
            account = record.get("userProfilePk") or record.get("userProfilePK") or record.get("ownerId")
            if account:
                return account
    return None


def _read(path: Path) -> dict | None:
    try:
        story = json.loads(path.read_text(encoding="utf-8"))
        datetime.fromisoformat(story["fetched"])
        ok = isinstance(story["name"], str) and isinstance(story["year"], int) and len(story["records"]) == 3
        return story if ok and all(isinstance(part, list) for part in story["records"]) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None
