"""Run: python3 -m unittest discover -s ops/masters-contacts -p 'test_*.py'"""
import importlib.util
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("store", os.path.join(os.path.dirname(__file__), "store.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
PROFILE = "d1510c43-9ca4-4c12-96bd-cfdf99f594d5"
SECRET = "test-secret-with-at-least-thirty-two-characters"
class StoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = module.Store(os.path.join(self.temp.name, "contacts.sqlite"))
    def tearDown(self):
        self.temp.cleanup()
    def test_replace_revokes_hidden_channels_atomically(self):
        self.store.replace(PROFILE, [{"channel":"telegram","href":"https://t.me/samplemaster"}])
        self.assertEqual(len(self.store.read(PROFILE)), 1)
        self.store.replace(PROFILE, [])
        self.assertEqual(self.store.read(PROFILE), [])
    def test_invalid_snapshot_preserves_previous(self):
        good = [{"channel":"telegram","href":"https://t.me/samplemaster"}]
        self.store.replace(PROFILE, good)
        with self.assertRaises(ValueError):
            self.store.replace(PROFILE, [{"channel":"telegram","href":"javascript:alert(1)"}])
        self.assertEqual(self.store.read(PROFILE), good)
    def test_private_fields_rejected(self):
        with self.assertRaises(ValueError):
            self.store.replace(PROFILE, [{"channel":"telegram","href":"https://t.me/samplemaster","note":"private"}])
    def test_all_six_channels_and_duplicate_rejection(self):
        channels = [
            {"channel":"phone","href":"tel:+420607457986"},
            {"channel":"viber","href":"viber://chat?number=%2B420607457986"},
            {"channel":"whatsapp","href":"https://wa.me/420607457986"},
            {"channel":"telegram","href":"https://t.me/samplemaster"},
            {"channel":"instagram","href":"https://www.instagram.com/sample.master/"},
            {"channel":"messenger","href":"https://m.me/sample.master"},
        ]
        self.store.replace(PROFILE, channels)
        self.assertEqual(self.store.read(PROFILE), channels)
        with self.assertRaises(ValueError):
            self.store.replace(PROFILE, channels + [channels[0]])
        self.assertEqual(self.store.read(PROFILE), channels)
    def test_telegram_phone_deep_link(self):
        entry = [{"channel":"telegram","href":"https://t.me/+380997791168"}]
        self.store.replace(PROFILE, entry)
        self.assertEqual(self.store.read(PROFILE), entry)
    def test_two_profiles_are_isolated(self):
        other = "a1510c43-9ca4-4c12-96bd-cfdf99f594d5"
        first = [{"channel":"telegram","href":"https://t.me/samplemaster"}]
        second = [{"channel":"phone","href":"tel:+420607457986"}]
        self.store.replace(PROFILE, first)
        self.store.replace(other, second)
        self.store.replace(PROFILE, [])
        self.assertEqual(self.store.read(PROFILE), [])
        self.assertEqual(self.store.read(other), second)
    def test_http_auth_and_roundtrip(self):
        class TestHandler(module.Handler): pass
        TestHandler.store, TestHandler.secret = self.store, SECRET
        server = ThreadingHTTPServer(("127.0.0.1", 0), TestHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = "http://127.0.0.1:%s/%s" % (server.server_port, PROFILE)
        try:
            with self.assertRaises(HTTPError) as error:
                urlopen(url)
            self.assertEqual(error.exception.code, 401)
            with self.assertRaises(HTTPError) as wrong_secret:
                urlopen(Request(url, headers={"Authorization":"Bearer wrong-synthetic-secret"}))
            self.assertEqual(wrong_secret.exception.code, 401)
            import json
            body = json.dumps({"contacts":[{"channel":"phone","href":"tel:+420607457986"}]}).encode()
            with urlopen(Request(url, data=body, method="PUT", headers={"Authorization":"Bearer "+SECRET})) as response:
                self.assertEqual(response.status, 200)
            with urlopen(Request(url, headers={"Authorization":"Bearer "+SECRET})) as response:
                self.assertEqual(json.load(response)["contacts"][0]["channel"], "phone")
            invalid = json.dumps({"contacts":[{"channel":"phone","href":"javascript:alert(1)"}]}).encode()
            with self.assertRaises(HTTPError) as rejected:
                urlopen(Request(url, data=invalid, method="PUT", headers={"Authorization":"Bearer "+SECRET}))
            self.assertEqual(rejected.exception.code, 400)
            with urlopen(Request(url, headers={"Authorization":"Bearer "+SECRET})) as response:
                self.assertEqual(json.load(response)["contacts"], [{"channel":"phone","href":"tel:+420607457986"}])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=3)
if __name__ == "__main__": unittest.main()
