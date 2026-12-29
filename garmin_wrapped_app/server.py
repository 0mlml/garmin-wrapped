"""The local web server behind the page.

It listens on 127.0.0.1 only. Because any website you visit can still try to
send requests there, every request must name this server in its Host header,
and API calls must also carry a random token that changes on each run.
"""

from __future__ import annotations

import json
import secrets
import socketserver
import threading
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .cache import Cache
from .garmin import GarminClient, GarminError
from .stats import summarise

WEB = Path(__file__).with_name("web")
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/cards.js": ("cards.js", "text/javascript; charset=utf-8"),
    "/backdrop.js": ("backdrop.js", "text/javascript; charset=utf-8"),
    "/duel.js": ("duel.js", "text/javascript; charset=utf-8"),
    "/show.js": ("show.js", "text/javascript; charset=utf-8"),
    "/demo.json": ("demo.json", "application/json"),
}
CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)
MAX_BODY = 8192
MAX_NAME = 20
FIRST_YEAR = 2005


class Job:
    """One fetch at a time. Holds the finished summary, never the key."""

    def __init__(self, make_client=GarminClient, cache: Cache | None = None):
        self.cache = cache
        self._make_client = make_client
        self._lock = threading.Lock()
        self._status = {"state": "idle"}

    def status(self) -> dict:
        with self._lock:
            return dict(self._status)

    def _set(self, **status) -> None:
        with self._lock:
            self._status = status

    def _progress(self, message: str) -> None:
        self._set(state="working", message=message)

    def start(self, key: str, year: int, name: str) -> bool:
        with self._lock:
            if self._status["state"] == "working":
                return False
            self._status = {"state": "working", "message": "Signing in to Garmin"}
        threading.Thread(target=self._run, args=(key, year, name), daemon=True).start()
        return True

    def _run(self, key: str, year: int, name: str) -> None:
        try:
            self._set(state="done", **self._fetch(key, year, name))
        except GarminError as error:
            self._set(state="error", message=str(error))
        except Exception as error:  # Name the type only: details could contain personal data.
            self._set(state="error", message=f"Something unexpected went wrong ({type(error).__name__}).")

    def _fetch(self, key: str, year: int, name: str) -> dict:
        client = self._make_client(on_progress=self._progress)
        client.log_in(key)
        today = date.today()
        start, end = date(year, 1, 1), min(date(year, 12, 31), today)
        results, missing = [], []
        for data_set, fetch in (
            ("daily summaries", client.daily_summaries),
            ("activities", client.activities),
            ("sleep", client.sleep_summaries),
        ):
            self._progress(f"Fetching {data_set}")
            try:
                results.append(fetch(start, end))
            except GarminError as error:
                # One unavailable data set shouldn't cost you the others.
                if error.status is None or error.status in (401, 429):
                    raise
                results.append([])
                missing.append(data_set)
        if len(missing) == 3:
            raise GarminError("Garmin accepted the key but refused every request for data. Try again later.")
        if self.cache and not missing:
            try:
                self.cache.save(name, year, results)
            except OSError:
                missing.append("a saved copy (couldn't write to the cache folder)")
        return {"summary": summarise(year, today, *results), "missing": missing}


class WrappedServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port: int = 0, job: Job | None = None):
        super().__init__(("127.0.0.1", port), Handler)
        self.job = job or Job()
        self.token = secrets.token_urlsafe(32)
        self.hosts = {f"127.0.0.1:{self.server_port}", f"localhost:{self.server_port}"}

    def server_bind(self) -> None:
        # HTTPServer.server_bind also does a DNS lookup, which can be slow.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    @property
    def url(self) -> str:
        # Browsers don't send the part after # to any server.
        return f"http://127.0.0.1:{self.server_port}/#token={self.token}"


class Handler(BaseHTTPRequestHandler):
    server: WrappedServer
    timeout = 30

    def do_GET(self) -> None:
        if not self._allowed_origin():
            return
        path = self.path.split("?", 1)[0]
        if path in FILES:
            name, content_type = FILES[path]
            self._send(200, (WEB / name).read_bytes(), content_type)
        elif path == "/api/status":
            if self._has_token():
                self._json(200, self.server.job.status())
        elif path == "/api/stories":
            if self._has_token():
                self._json(200, self._stories())
        else:
            self._json(404, {"message": "Not found"})

    def do_POST(self) -> None:
        if not self._allowed_origin() or not self._has_token():
            return
        action = {"/api/generate": self._generate, "/api/open": self._open, "/api/remove": self._remove}.get(self.path)
        if not action:
            return self._json(404, {"message": "Not found"})
        try:
            length = int(self.headers.get("Content-Length", ""))
            if not 0 < length <= MAX_BODY:
                raise ValueError
            action(json.loads(self.rfile.read(length)))
        except (ValueError, KeyError, TypeError, AttributeError):
            self._json(400, {"message": "That request didn't make sense."})

    def _generate(self, body: dict) -> None:
        key, year = body["key"].strip(), int(body["year"])
        name = " ".join(str(body.get("name") or "Me").split())[:MAX_NAME]
        if not key or not key.isascii() or not key.isprintable() or " " in key:
            return self._json(400, {"message": "That doesn't look like an API key. Copy it again from Garmin Connect."})
        if not FIRST_YEAR <= year <= date.today().year:
            return self._json(400, {"message": "Pick a year that has already started."})
        if not self.server.job.start(key, year, name):
            return self._json(409, {"message": "Already fetching. Wait for it to finish."})
        self._json(202, {"state": "working"})

    def _open(self, body: dict) -> None:
        cache = self.server.job.cache
        stories = cache.stories() if cache else {}
        if not body["ids"] or any(story_id not in stories for story_id in body["ids"]):
            return self._json(404, {"message": "That story is no longer in the cache."})
        opened = []
        for story in (stories[story_id] for story_id in body["ids"]):
            # Judge a saved year as of the day it was fetched.
            summary = summarise(story["year"], date.fromisoformat(story["fetched"][:10]),
                                *[[x for x in part if isinstance(x, dict)] for part in story["records"]])
            opened.append({"name": story["name"][:MAX_NAME], "summary": summary})
        self._json(200, {"stories": opened})

    def _remove(self, body: dict) -> None:
        if self.server.job.cache:
            self.server.job.cache.remove(body["id"])
        self._json(200, self._stories())

    def _stories(self) -> dict:
        cache = self.server.job.cache
        return {"enabled": bool(cache), "stories": [
            {"id": story_id, "name": story["name"][:MAX_NAME], "year": story["year"], "fetched": story["fetched"]}
            for story_id, story in (cache.stories() if cache else {}).items()
        ]}

    def _allowed_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if self.headers.get("Host") in self.server.hosts and (
            origin is None or origin in {f"http://{host}" for host in self.server.hosts}
        ):
            return True
        self._json(403, {"message": "Forbidden"})
        return False

    def _has_token(self) -> bool:
        given = self.headers.get("X-Token", "").encode("utf-8", "replace")
        if secrets.compare_digest(given, self.server.token.encode()):
            return True
        self._json(403, {"message": "This page is out of date. Open the address shown in the terminal."})
        return False

    def _json(self, status: int, value: dict) -> None:
        self._send(status, json.dumps(value).encode(), "application/json")

    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        for name, value in (
            ("Content-Type", content_type),
            ("Content-Length", str(len(body))),
            ("Content-Security-Policy", CSP),
            ("Cache-Control", "no-store"),
            ("Referrer-Policy", "no-referrer"),
            ("X-Content-Type-Options", "nosniff"),
        ):
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args) -> None:
        pass
