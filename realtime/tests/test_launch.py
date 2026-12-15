import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from launch import BUNDLE_PATH, make_server  # noqa: E402


class LoopbackTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = TemporaryDirectory()
        cls.addClassCleanup(cls.work.cleanup)
        root = Path(cls.work.name) / "game"
        (root / "scripts").mkdir(parents=True)
        cls.original = b"<html><head><title>Syrup Town</title></head><body>Text</body></html>"
        cls.entry = root / "index.html"
        cls.entry.write_bytes(cls.original)
        (root / "scripts/index.js").write_bytes(b"var version = 14;")
        cls.server = make_server(root, "web", 0, Path(cls.work.name) / "state")
        cls.addClassCleanup(cls.server.server_close)
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)

    def request(self, path, body=None, headers=None):
        payload = None if body is None else json.dumps(body).encode()
        request = Request(self.server.origin + path, payload, headers or {})
        with urlopen(request, timeout=3) as response:
            return response.read()

    def test_injection_and_original_bytes(self):
        html = self.request("/syrup-town/")
        self.assertIn(BUNDLE_PATH.encode(), html)
        self.assertEqual(self.entry.read_bytes(), self.original)
        self.assertEqual(self.request("/syrup-town/scripts/index.js?v=14"), b"var version = 14;")
        self.assertIn(b"VNRevivalGameAdapter", self.request(BUNDLE_PATH))

    def test_cross_origin_and_missing_token_are_rejected(self):
        for path, body, headers, expected in (
            (BUNDLE_PATH, None, {"Host": "unexpected.invalid"}, 403),
            (BUNDLE_PATH, None, {"Sec-Fetch-Site": "cross-site"}, 403),
            ("/v1/health", None, {}, 401),
            ("/v1/vnrevival/translation-config", {}, {"Origin": "https://unexpected.invalid"}, 403),
        ):
            with self.subTest(path=path, expected=expected), self.assertRaises(HTTPError) as failure:
                self.request(path, body, headers)
            self.assertEqual(failure.exception.code, expected)
            failure.exception.close()

    def test_bundled_glossary_and_model_boundary(self):
        headers = {"X-VNRevival-Token": self.server.auth_token}
        data = json.loads(self.request("/v1/vnrevival/translation-config", {"gameSlug": "syrup-town", "locale": "ru"}, headers))
        self.assertEqual(len(data["glossary"].splitlines()), data["entries"])
        self.assertIn("Yu = Ю", data["glossary"])
        self.assertIn("{targetName}", data["systemPrompt"])
        for model in ("gpt-6-astra", "provider/GPT-6-A_S_T_R_A"):
            with self.assertRaises(HTTPError) as failure:
                self.request("/v1/openai-compatible/translate", {
                    "target": "ru", "targetName": "Russian", "text": "Test",
                    "model": model, "preset": "custom", "baseURL": self.server.origin + "/never-called",
                }, headers)
            with failure.exception as response:
                self.assertEqual(response.code, 400)
                self.assertEqual(json.load(response)["error"], "openai_model_forbidden")
