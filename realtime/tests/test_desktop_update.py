from base64 import b64encode
from io import BytesIO
from pathlib import Path
import shutil
import sys
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import desktop_update as update


def link(identifier):
    return f"https://mega.nz/file/{identifier}#" + "A" * 43


class ChannelTest(unittest.TestCase):
    def test_reads_public_links_inside_posts(self):
        encoded = b64encode(link("Release1").encode()).decode()
        page = (
            f'<a href="{link("Outside1")}">Profile</a>'
            f'<div class="post-body"><div><a href="/away?url={encoded}">Desktop</a></div>'
            f'<a href="{link("Release1")}">Same file</a>'
            '<a href="/away?url=%25">Broken</a></div>'
            f'<a href="{link("Outside2")}">Comment</a>'
        )
        self.assertEqual(list(update.ReleaseLinks(page).links), [link("Release1")])

    def test_chooses_latest_full_desktop_release_by_numeric_version(self):
        files = [
            ("Syrup Town v20 Upgrade WEBP.rar", "Upgrade1"),
            ("Syrup Town v21.apk", "Android1"),
            ("Syrup Town v14.2 WEBP.rar", "Desktop1"),
            ("Syrup Town v14.10 WEBP.rar", "Desktop2"),
        ]
        records = [{"name": name, "url": link(code), "size": 55} for name, code in files]
        with patch.object(update, "channel_links", return_value=[]), patch.object(update, "mega", return_value=records):
            self.assertEqual(update.latest_release(), update.Release("14.10", link("Desktop2"), 55))


class InstallationTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.old = self.root / "original"
        self.old.mkdir()
        self.archive = self.root / "sample.tar"
        self.data = self.root / "data"
        for name, contents in self.game_files("14").items():
            path = self.old / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(contents)

    @staticmethod
    def game_files(version):
        return {
            "index.html": b'<head><title>Syrup Town</title><script src="scripts/index.js"></script></head>',
            "scripts/index.js": f"var version = {version};".encode(),
            "images-webp/test.webp": b"unaltered test media",
        }

    def make_archive(self, version, identifier="Update01", *, unsafe=False):
        with tarfile.open(self.archive, "w") as archive:
            files = self.game_files(version)
            if unsafe:
                files["../outside.txt"] = b"outside staging"
            for name, data in files.items():
                entry = tarfile.TarInfo(f"{update.ARCHIVE_ROOT}/{name}")
                entry.size = len(data)
                archive.addfile(entry, BytesIO(data))
        return update.Release(version, link(identifier), self.archive.stat().st_size)

    def install(self, release, remembered=None):
        def copy(action, payload):
            self.assertEqual(action, "download")
            shutil.copyfile(self.archive, payload["path"])

        with patch.object(update, "latest_release", return_value=release), patch.object(update, "mega", side_effect=copy):
            return update.update_game(self.data, remembered, lambda *_: None)

    def test_update_activates_complete_game_then_starts_offline(self):
        release = self.make_archive("15")
        new = self.install(release, self.old)
        self.assertEqual(new, self.data / "games" / release.folder / update.ARCHIVE_ROOT)
        self.assertEqual((new / "scripts/index.js").read_text(), "var version = 15;")
        self.assertEqual((new / "images-webp/test.webp").read_bytes(), b"unaltered test media")
        self.assertEqual((self.old / "scripts/index.js").read_text(), "var version = 14;")
        with patch.object(update, "latest_release", side_effect=OSError("Offline")):
            self.assertEqual(update.update_game(self.data, self.old, lambda *_: None), new)

    def test_same_version_replacement_is_detected_for_managed_games(self):
        first = self.install(self.make_archive("15"))
        second = self.install(self.make_archive("15", "Update02"))
        self.assertNotEqual(first, second)
        self.assertTrue(first.is_dir())
        self.assertEqual(update.game_version(second), update.version_key("15"))

    def test_wrong_version_preserves_previous_install(self):
        actual = self.make_archive("15")
        advertised = update.Release("16", actual.link, actual.size)
        self.assertEqual(self.install(advertised, self.old), self.old)
        self.assertFalse((self.data / "games" / advertised.folder).exists())
        with self.assertRaisesRegex(OSError, "version differs from the advertised release"):
            self.install(advertised)

    def test_traversal_is_rejected_before_game_activation(self):
        release = self.make_archive("15", unsafe=True)
        with self.assertRaisesRegex(OSError, "unexpected or duplicate path"):
            self.install(release)
        self.assertFalse((self.data / "games" / release.folder).exists())

    def test_current_remembered_game_does_not_download_again(self):
        release = self.make_archive("14")
        with patch.object(update, "latest_release", return_value=release), patch.object(update, "mega") as download:
            self.assertEqual(update.update_game(self.data, self.old, lambda *_: None), self.old)
        download.assert_not_called()
