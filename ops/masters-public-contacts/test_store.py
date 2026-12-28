import importlib.util
import pathlib
import tempfile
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

    def test_reject_extra_fields(self):
        self.assertFalse(module.validate([{"channel": "phone", "href": "tel:+420607457986", "private": "secret"}]))

if __name__ == "__main__":
    unittest.main()
