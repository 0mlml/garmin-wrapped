import json
import ssl
import threading
import unittest
import urllib.error
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock
from urllib.parse import parse_qs, urlsplit

from garmin_wrapped_app import garmin
from garmin_wrapped_app.garmin import GarminClient, GarminError, chunks

START, END = date(2025, 1, 1), date(2025, 12, 31)


class FakeGarmin(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        self.server.seen.append((self.command, url.path, query, self.headers["Authorization"]))
        status, headers, body = self.server.answer(url.path, query)
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())

    do_POST = do_GET

    def log_message(self, *args):
        pass


class ClientTest(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), FakeGarmin)
        self.server.seen = []
        threading.Thread(target=self.server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.waits = []
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        self.client = GarminClient(self.base, sleep=self.waits.append)

    def answers(self, function):
        self.server.answer = function

    def test_key_is_only_used_for_the_token(self):
        self.answers(lambda path, q: (200, {}, b"a.b.c\n") if path == garmin.TOKEN_PATH else (200, {}, {"data": []}))
        self.client.log_in("secret")
        self.client.daily_summaries(START, START)
        self.assertEqual([(m, auth) for m, _, _, auth in self.server.seen],
                         [("POST", "ApiKey secret"), ("GET", "Bearer a.b.c")])

    def test_bad_key(self):
        self.answers(lambda path, q: (401, {}, {}))
        with self.assertRaisesRegex(GarminError, "didn't accept that key"):
            self.client.log_in("secret")

    def test_activity_paging(self):
        everything = [{"activityId": n} for n in range(garmin.PAGE_SIZE * 2 + 5)]
        self.answers(lambda path, q: (200, {}, everything[int(q["start"]):int(q["start"]) + int(q["limit"])]))
        self.assertEqual(len(self.client.activities(START, END)), len(everything))
        self.assertEqual(len(self.server.seen), 3)

    def test_paging_stops_if_garmin_repeats_a_page(self):
        self.answers(lambda path, q: (200, {}, [{"activityId": n} for n in range(garmin.PAGE_SIZE)]))
        self.assertEqual(len(self.client.activities(START, END)), garmin.PAGE_SIZE)
        self.assertEqual(len(self.server.seen), 2)

    def test_daily_uses_short_ranges(self):
        def answer(path, q):  # Garmin really does answer 500 to a full year.
            days = (date.fromisoformat(q["endDate"]) - date.fromisoformat(q["startDate"])).days
            return (500, {}, {}) if days > 27 else (200, {}, {"data": [{"calendarDate": q["startDate"]}]})
        self.answers(answer)
        self.assertEqual(len(self.client.daily_summaries(START, END)), 14)

    def test_sleep_ranges(self):
        self.answers(lambda path, q: (200, {}, b""))
        self.assertEqual(self.client.sleep_summaries(START, END), [])
        self.assertEqual(len(self.server.seen), 12)

    def test_retries_after_429(self):
        replies = [(429, {"Retry-After": "14"}, {}), (200, {}, {"data": [{"a": 1}]})]
        self.answers(lambda path, q: replies.pop(0))
        self.assertEqual(self.client.daily_summaries(START, START), [{"a": 1}])
        self.assertEqual(self.waits, [14])

    def test_long_429_gives_up(self):
        self.answers(lambda path, q: (429, {"Retry-After": "900"}, {}))
        with self.assertRaisesRegex(GarminError, "limiting requests"):
            self.client.daily_summaries(START, END)
        self.assertEqual(self.waits, [])

    def test_redirects_are_refused(self):
        self.answers(lambda path, q: (302, {"Location": self.base + "/elsewhere"}, {}))
        with self.assertRaises(GarminError):
            self.client.log_in("secret")
        self.assertEqual(len(self.server.seen), 1)

    def test_certificate_error_explains_itself(self):
        error = urllib.error.URLError(ssl.SSLCertVerificationError("bad"))
        with mock.patch.object(self.client._opener, "open", side_effect=error):
            with self.assertRaisesRegex(GarminError, "Install Certificates.command"):
                self.client.log_in("secret")

    def test_chunks_cover_range_once(self):
        ranges = list(chunks(date(2024, 1, 1), date(2024, 12, 31), 31))
        self.assertEqual(sum((b - a).days + 1 for a, b in ranges), 366)
        self.assertEqual(ranges[-1][1], date(2024, 12, 31))
