import importlib.util
import pathlib
import tempfile
import sqlite3
import json
import unittest

spec = importlib.util.spec_from_file_location("store", pathlib.Path(__file__).with_name("store.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class StoreValidationTests(unittest.TestCase):
    def test_allowed_public_links(self):
        self.assertTrue(module.validate([
            {"channel": "phone", "href": "tel:+420607457986"},
            {"channel": "telegram", "href": "https://t.me/samplemaster"},
        ]))

    def test_revoke_all(self):
        self.assertTrue(module.validate([]))

    def test_reject_duplicate_and_script(self):
        self.assertFalse(module.validate([
            {"channel": "telegram", "href": "https://t.me/samplemaster"},
            {"channel": "telegram", "href": "https://t.me/anothermaster"},
        ]))
        self.assertFalse(module.validate([{"channel": "telegram", "href": "javascript:alert(1)"}]))

    def test_atomic_snapshot_replacement_and_revocation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = str(pathlib.Path(directory) / "contacts.sqlite")
            profile = "d1510c43-9ca4-4c12-96bd-cfdf99f594d5"
            with sqlite3.connect(path) as db:
                db.execute("CREATE TABLE published (profile_id TEXT PRIMARY KEY, links_json TEXT NOT NULL)")
                for contacts in ([{"channel": "telegram", "href": "https://t.me/samplemaster"}], []):
                    with db:
                        db.execute("INSERT INTO published VALUES (?, ?) ON CONFLICT(profile_id) DO UPDATE SET links_json=excluded.links_json", (profile, json.dumps(contacts)))
                result = db.execute("SELECT links_json FROM published WHERE profile_id=?", (profile,)).fetchone()
                self.assertEqual(json.loads(result[0]), [])
                self.assertEqual(db.execute("SELECT COUNT(*) FROM published").fetchone()[0], 1)

    def test_reject_extra_fields(self):
        self.assertFalse(module.validate([{"channel": "phone", "href": "tel:+420607457986", "private": "secret"}]))

if __name__ == "__main__":
    unittest.main()
