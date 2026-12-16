import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from launch import BUNDLE_PATH, VERSION, make_server, validate_game_folder  # noqa: E402


class LoopbackTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = TemporaryDirectory()
        cls.addClassCleanup(cls.work.cleanup)
        root = Path(cls.work.name) / "game"
        (root / "scripts").mkdir(parents=True)
        (root / "images-webp").mkdir()
        (root / "images-webp/test.webp").write_bytes(b"original media bytes")
        cls.original = (
            b'<html><head><title>Syrup Town</title><script src="scripts/index.js"></script>'
            b'</head><body>Text</body></html>'
        )
        cls.entry = root / "index.html"
        cls.root = root
        cls.entry.write_bytes(cls.original)
        (root / "scripts/index.js").write_bytes(b"var version = 14;")
        cls.server = make_server(root, 0, Path(cls.work.name) / "state")
        cls.addClassCleanup(cls.server.server_close)
        Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)

    def request(self, path, body=None, headers=None):
        payload = None if body is None else json.dumps(body).encode()
        request = Request(self.server.origin + path, payload, headers or {})
        with urlopen(request, timeout=3) as response:
            return response.read()

    def test_injection_and_original_bytes(self):
        html = self.request("/")
        self.assertIn(BUNDLE_PATH.encode(), html)
        self.assertIn(f'scripts/index.js?vnrevival={VERSION}'.encode(), html)
        self.assertEqual(self.entry.read_bytes(), self.original)
        self.assertEqual(self.request("/scripts/index.js?v=14"), b"var version = 14;")
        self.assertIn(b"VNRevivalGameAdapter", self.request(BUNDLE_PATH))
        self.assertNotIn(b'"supportedVersions"', self.request(BUNDLE_PATH))

    def test_original_media_and_absent_web_routes(self):
        self.assertEqual(self.request("/images-webp/test.webp"), b"original media bytes")
        for path in ("/syrup-town/", "/images-webp/missing.webp"):
            with self.subTest(path=path), self.assertRaises(HTTPError) as failure:
                self.request(path)
            with failure.exception as response:
                self.assertEqual(response.code, 404)
                self.assertIsNone(response.headers.get("Location"))

    def test_cli_rejects_web_mode_with_a_valid_game_folder(self):
        launcher = Path(__file__).resolve().parents[1] / "launch.py"
        result = subprocess.run(
            [sys.executable, "-B", str(launcher), "web", str(self.root), "--port", "0"],
            capture_output=True, text=True, timeout=5,
        )
        self.assertEqual(result.returncode, 2)
        self.assertIn("invalid choice: 'web'", result.stderr)

    def test_replaced_script_is_served_at_the_same_url(self):
        path = self.root / "scripts/updated.js"
        path.write_bytes(b"var version = 14;")
        url = self.server.origin + "/scripts/updated.js"
        with urlopen(url, timeout=3) as response:
            self.assertEqual(response.read(), b"var version = 14;")
            modified = response.headers["Last-Modified"]
        old_stat = path.stat()
        path.write_bytes(b"var version = 15;")
        os.utime(path, ns=(old_stat.st_atime_ns, old_stat.st_mtime_ns))
        with urlopen(Request(url, headers={"If-Modified-Since": modified}), timeout=3) as response:
            self.assertEqual(response.read(), b"var version = 15;")
            self.assertEqual(response.headers["Cache-Control"], "no-store")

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


class UpdatedGameFolderTest(unittest.TestCase):
    def test_updated_game_with_a_renamed_script_and_no_version_declaration(self):
        with TemporaryDirectory() as temporary:
            game = Path(temporary)
            (game / "scripts").mkdir()
            (game / "scripts/next.mjs").write_text('console.log("Syrup Town");')
            (game / "images-png").mkdir()
            (game / "index.html").write_text(
                '<HTML><HEAD><TITLE>Syrup Town v15</TITLE>'
                '<script type="module" src="./scripts/next.mjs?build=next"></script></HEAD></HTML>'
            )
            with make_server(game, 0, game / "state") as server:
                worker = Thread(target=server.serve_forever, daemon=True)
                worker.start()
                try:
                    with urlopen(server.origin, timeout=3) as response:
                        html = response.read()
                        self.assertIn(BUNDLE_PATH.encode(), html)
                        self.assertIn(f'./scripts/next.mjs?build=next&amp;vnrevival={VERSION}'.encode(), html)
                finally:
                    server.shutdown()

            (game / "scripts/next.mjs").unlink()
            with self.assertRaisesRegex(ValueError, "local script"):
                validate_game_folder(game)
