import http.client
import json
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path

from garmin_wrapped_app.cache import Cache
from garmin_wrapped_app.garmin import GarminError
from garmin_wrapped_app.server import FILES, Job, WrappedServer


class FakeClient:
    fail = {}

    def __init__(self, on_progress):
        pass

    def log_in(self, key):
        if key == "bad":
            raise GarminError("Garmin didn't accept that key.", 401)

    def _answer(self, name, value):
        if name in self.fail:
            raise GarminError("no", self.fail[name])
        return value

    def daily_summaries(self, start, end):
        return self._answer("daily", [{"calendarDate": "2024-05-01", "movement": {"steps": {"value": 5}}}])

    def activities(self, start, end):
        return self._answer("activities", [])

    def sleep_summaries(self, start, end):
        return self._answer("sleep", [])


class ServerTest(unittest.TestCase):
    def setUp(self):
        FakeClient.fail = {}
        self.server = WrappedServer(job=Job(FakeClient))
        threading.Thread(target=self.server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, method, path, body=None, **headers):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        self.addCleanup(connection.close)
        connection.request(method, path, body, {k.replace("_", "-"): v for k, v in headers.items()})
        response = connection.getresponse()
        return response, response.read()

    def generate(self, key="good", year=2024):
        response, _ = self.call("POST", "/api/generate", json.dumps({"key": key, "year": year}), X_Token=self.server.token)
        return response.status

    def finish(self):
        for _ in range(100):
            status = json.loads(self.call("GET", "/api/status", X_Token=self.server.token)[1])
            if status["state"] != "working":
                return status
            time.sleep(0.02)
        self.fail("job never finished")

    def test_serves_only_listed_files(self):
        for path in FILES:
            response, body = self.call("GET", path)
            self.assertEqual(response.status, 200, path)
            self.assertIn("default-src 'none'", response.headers["Content-Security-Policy"])
            self.assertNotIn(self.server.token.encode(), body)
        for path in ("/../server.py", "/server.py", "/%2e%2e/server.py"):
            self.assertEqual(self.call("GET", path)[0].status, 404)

    def test_rejects_other_hosts_and_origins(self):
        token = self.server.token
        self.assertEqual(self.call("GET", "/", Host="evil.example")[0].status, 403)
        self.assertEqual(self.call("GET", "/api/status", Origin="https://evil.example", X_Token=token)[0].status, 403)
        self.assertEqual(self.call("POST", "/api/generate", "{}", Origin="null", X_Token=token)[0].status, 403)

    def test_rejects_missing_or_wrong_token(self):
        self.assertEqual(self.call("GET", "/api/status")[0].status, 403)
        self.assertEqual(self.call("POST", "/api/generate", "{}", X_Token="wrong")[0].status, 403)

    def test_listens_on_loopback_only(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def test_generates(self):
        self.assertEqual(self.generate(), 202)
        status = self.finish()
        self.assertEqual((status["state"], status["summary"]["steps"]["total"]), ("done", 5))

    def test_bad_input(self):
        self.assertEqual(self.generate(year=2999), 400)
        self.assertEqual(self.generate(key="two words"), 400)
        self.assertEqual(self.generate(key="new\nline"), 400)
        self.assertEqual(self.call("POST", "/api/generate", "[]", X_Token=self.server.token)[0].status, 400)

    def test_bad_key_can_be_retried(self):
        self.generate(key="bad")
        self.assertEqual(self.finish()["state"], "error")
        self.assertEqual(self.generate(), 202)

    def test_one_missing_data_set_is_survivable(self):
        FakeClient.fail = {"sleep": 403}
        self.generate()
        self.assertEqual(self.finish()["missing"], ["sleep"])

    def post(self, path, **body):
        response, answer = self.call("POST", path, json.dumps(body), X_Token=self.server.token)
        return response.status, json.loads(answer)

    def test_nothing_is_cached_by_default(self):
        self.generate()
        self.finish()
        listed = json.loads(self.call("GET", "/api/stories", X_Token=self.server.token)[1])
        self.assertEqual(listed, {"enabled": False, "stories": []})
        self.assertEqual(self.post("/api/open", ids=["me-2024"])[0], 404)

    def with_cache(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.server.job.cache = Cache(Path(folder.name) / "new")
        return self.server.job.cache

    def test_cache_round_trip(self):
        cache = self.with_cache()
        for name in ("Sam", "Alex", "Sam"):
            self.assertEqual(self.post("/api/generate", key="supersecret", year=2024, name=name)[0], 202)
            fetched = self.finish()["summary"]
        path = cache.folder / "sam-2024.json"
        self.assertNotIn("supersecret", path.read_text())
        if os.name == "posix":
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(list(cache.stories()), ["alex-2024", "sam-2024"])
        status, opened = self.post("/api/open", ids=["sam-2024", "alex-2024"])
        self.assertEqual([x["name"] for x in opened["stories"]], ["Sam", "Alex"])
        self.assertEqual(opened["stories"][0]["summary"], fetched)
        self.assertEqual(self.call("POST", "/api/remove", "{}", X_Token="wrong")[0].status, 403)
        self.assertEqual([x["id"] for x in self.post("/api/remove", id="sam-2024")[1]["stories"]], ["alex-2024"])

    def test_similar_names_get_their_own_files(self):
        cache = self.with_cache()
        for name in ("Jo!", "Jo?", "Jo!"):
            cache.save(name, 2024, [[], [], []])
        self.assertEqual(sorted(cache.stories()), ["jo-2-2024", "jo-2024"])

    def test_accounts_never_overwrite_each_other(self):
        cache = self.with_cache()
        one, two = [[[{"userProfilePk": n}], [], []] for n in (1, 2)]
        cache.save("Me", 2024, one)
        cache.save("Me", 2024, two)
        self.assertEqual({k: v["account"] for k, v in cache.stories().items()}, {"me-2024": 1, "me-2-2024": 2})
        cache.save("Sam", 2024, two)  # The same account with a new name replaces its old file.
        self.assertEqual({k: v["account"] for k, v in cache.stories().items()}, {"me-2024": 1, "sam-2024": 2})
        cache.save("Sam", 2023, two)
        self.assertEqual(len(cache.stories()), 3)

    def test_cache_ids_cannot_leave_the_folder(self):
        cache = self.with_cache()
        cache.save("Me", 2024, [[], [], []])
        outside = cache.folder.parent / "outside.json"
        outside.write_text((cache.folder / "me-2024.json").read_text())
        self.assertEqual(self.post("/api/open", ids=["../outside"])[0], 404)
        self.post("/api/remove", id="../outside")
        self.assertTrue(outside.exists())

    def test_damaged_files_are_ignored(self):
        cache = self.with_cache()
        cache.save("Me", 2024, [[], [], []])
        (cache.folder / "bad-2024.json").write_text("{")
        (cache.folder / "odd-2024.json").write_text('{"name": 3, "year": 2024, "fetched": "2024-01-01", "records": [1, 2, 3]}')
        self.assertEqual(list(cache.stories()), ["me-2024"])

    def test_incomplete_fetches_are_not_cached(self):
        cache = self.with_cache()
        FakeClient.fail = {"sleep": 500}
        self.generate()
        self.finish()
        self.assertEqual(cache.stories(), {})

    def test_rate_limit_is_reported(self):
        FakeClient.fail = {"activities": 429}
        self.generate()
        self.assertEqual(self.finish()["state"], "error")
