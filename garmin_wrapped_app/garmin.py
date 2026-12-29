"""Small read-only client for the Garmin Connect Personal API.

This is the only file that talks to the internet, and BASE_URL is the only
place it talks to. The API key and token are held in memory and never logged.
"""

from __future__ import annotations

import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

from . import __version__

BASE_URL = "https://personal.connectapi.garmin.com"
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
DAILY_PATH = "/usersummary-service/v2/dailysummaries"
ACTIVITIES_PATH = "/activitylist-service/activities/search/activities"
SLEEP_PATH = "/sleep-service/sleep/dailySleepSummariesByDate"

PAGE_SIZE = 99
MAX_PAGES = 200
MAX_ATTEMPTS = 4
MAX_WAIT_SECONDS = 120


class GarminError(Exception):
    """A problem worth showing to the user as is."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    """urllib would resend the Authorization header to a redirect's target."""

    def redirect_request(self, *args, **kwargs):
        return None


class GarminClient:
    def __init__(self, base_url: str = BASE_URL, on_progress=None, sleep=time.sleep):
        self._base_url = base_url
        self._progress = on_progress or (lambda message: None)
        self._sleep = sleep
        self._token = ""
        self._opener = urllib.request.build_opener(
            _NoRedirects, urllib.request.HTTPSHandler(context=ssl.create_default_context())
        )

    def log_in(self, api_key: str) -> None:
        """Swap the API key for an access token that lasts up to 24 hours."""
        try:
            body = self._request("POST", TOKEN_PATH, f"ApiKey {api_key}", "*/*")
        except GarminError as error:
            if error.status in (400, 401, 403):
                raise GarminError(
                    "Garmin didn't accept that key. Check that you copied all of it and that it hasn't expired.",
                    error.status,
                ) from None
            raise
        self._token = body.decode("utf-8", "replace").strip()
        if not self._token or any(c.isspace() for c in self._token):
            raise GarminError("Garmin sent back an access token this app doesn't understand.")

    def daily_summaries(self, start: date, end: date) -> list:
        # The docs allow a year per request, but Garmin answers that with a 500.
        days = []
        for a, b in chunks(start, end, 28):
            self._progress(f"Counting steps from {a:%B}")
            result = self._get(DAILY_PATH, startDate=a, endDate=b)
            days += _records(result.get("data") if isinstance(result, dict) else result)
        return days

    def activities(self, start: date, end: date) -> list:
        found = {}
        for page in range(MAX_PAGES):
            batch = _records(self._get(
                ACTIVITIES_PATH, start=page * PAGE_SIZE, limit=PAGE_SIZE, startDate=start, endDate=end
            ))
            before = len(found)
            for activity in batch:
                found[activity.get("activityId")] = activity
            if len(batch) < PAGE_SIZE or len(found) == before:
                break
            self._progress(f"Found {len(found)} activities so far")
        return list(found.values())

    def sleep_summaries(self, start: date, end: date) -> list:
        nights = []
        for a, b in chunks(start, end, 31):
            self._progress(f"Reading sleep from {a:%B}")
            nights += _records(self._get(SLEEP_PATH, startDate=a, endDate=b))
        return nights

    def _get(self, path: str, **params):
        query = urllib.parse.urlencode({k: str(v) for k, v in params.items()})
        body = self._request("GET", f"{path}?{query}", f"Bearer {self._token}", "application/json")
        if not body.strip():
            return None
        try:
            return json.loads(body)
        except ValueError:
            raise GarminError("Garmin sent back something that isn't JSON.") from None

    def _request(self, method: str, path: str, authorization: str, accept: str) -> bytes:
        request = urllib.request.Request(self._base_url + path, method=method, headers={
            "Authorization": authorization,
            "Accept": accept,
            "User-Agent": f"garmin-wrapped/{__version__}",
        })
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                with self._opener.open(request, timeout=60) as response:
                    return response.read()
            except urllib.error.HTTPError as error:
                status, headers = error.code, error.headers
                error.close()
                if status == 429:
                    wait = _retry_after(headers.get("Retry-After"), 5 * 2 ** attempt)
                    if wait > MAX_WAIT_SECONDS or attempt == MAX_ATTEMPTS:
                        raise GarminError(
                            "Garmin is limiting requests for your key. Wait a while, then try again.", status
                        ) from None
                    self._progress(f"Garmin asked us to slow down. Waiting {wait} seconds")
                    self._sleep(wait)
                elif status >= 500 and attempt < MAX_ATTEMPTS:
                    self._sleep(2 ** attempt)
                else:
                    raise GarminError(f"Garmin answered with error {status}.", status) from None
            except (urllib.error.URLError, OSError) as error:
                reason = getattr(error, "reason", error)
                if isinstance(reason, ssl.SSLCertVerificationError):
                    raise GarminError(
                        "Python couldn't verify Garmin's certificate, so nothing was sent. On a Mac with Python "
                        "from python.org, open Applications > Python 3.x, run \"Install Certificates.command\", "
                        "then try again. On a work or school network, the network itself may be the cause."
                    ) from None
                if attempt == MAX_ATTEMPTS:
                    raise GarminError(f"Couldn't reach Garmin: {reason}") from None
                self._sleep(2 ** attempt)
        raise AssertionError("unreachable")


def chunks(start: date, end: date, days: int):
    """Split an inclusive date range into inclusive ranges of at most `days`."""
    while start <= end:
        stop = min(end, start + timedelta(days=days - 1))
        yield start, stop
        start = stop + timedelta(days=1)


def _retry_after(value, default: int) -> int:
    try:
        return max(1, int(value))
    except (TypeError, ValueError):
        return default


def _records(value) -> list:
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []
