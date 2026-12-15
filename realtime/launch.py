#!/usr/bin/env python3
"""Open Syrup Town over loopback with the realtime translator."""

import argparse
from functools import partial
from html import escape
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
import secrets
import subprocess
import sys
import tempfile
import unicodedata
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent
UPSTREAM = ROOT / "upstream"
sys.path.insert(0, str(UPSTREAM))
from local_service import (  # noqa: E402
    BridgeError, LocalServiceBridge, LocalServiceHTTPServer, LocalServiceRequestHandler,
    OPENAI_COMPATIBLE_DEFAULT_SYSTEM_PROMPT,
)

GAME = json.loads((ROOT / "game.json").read_text(encoding="utf-8"))
VERSION = "0.2.0"
BUNDLE_PATH = "/__syrup_translator.js"
WEB_ORIGIN = "https://noodlejacuzzi.neocities.org/syrup-town/"
ENTRIES = {"index.html", "mobile.html"}
MEDIA_ROOTS = {"images-webp", "images-png", "images-mp4", "sound"}
MEDIA_SUFFIXES = {".webp", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".gif", ".mp4", ".webm", ".ogg", ".wav", ".mp3", ".otf", ".ttf", ".woff", ".woff2"}
GAME_CODE_SUFFIXES = {".js", ".mjs", ".json"}
CHARACTER_PROMPT = """
Use the terminology and the character facts in the glossary when they match the current sense.
In Russian, preserve the source's address, identity and degree of formality. Use feminine occupations
and agreement where the speaker or referent is known and the form is idiomatic. For variable or
unknown player/NPC identity, use the name, second person, present tense or a neutral rephrasing.
Do not infer gender from a name, portrait or occupation. Preserve player-chosen names, all gameplay
quantities, signs, units, conditions and turn counts. Keep card names distinct from card rules.
""".strip()


class GameEntry(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.html = html.decode("utf-8-sig", errors="replace")
        self.line_starts = [0, *(match.end() for match in re.finditer("\n", self.html))]
        self.in_title = False
        self.title = []
        self.scripts = []
        self.head_end = None
        self.feed(self.html)

    def source_offset(self):
        line, column = self.getpos()
        return self.line_starts[line - 1] + column

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.in_title = True
        elif tag == "script":
            source = dict(attrs).get("src")
            if source:
                start = self.source_offset()
                self.scripts.append((source, attrs, start, start + len(self.get_starttag_text())))

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        elif tag == "head" and self.head_end is None:
            self.head_end = self.source_offset()

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)

    def with_translator(self, prefix):
        if self.head_end is None:
            return self.html.encode("utf-8")
        attachment = f'<script defer src="{BUNDLE_PATH}"></script>\n'
        edits = [(self.head_end, self.head_end, attachment)]
        for source, attrs, start, end in self.scripts:
            if local_script_path(source, prefix) is None:
                continue
            # Use a fresh URL across translator upgrades, including profiles with
            # responses cached before the launcher sent no-store for game code.
            url = urlsplit(source)
            query = f"{url.query}&vnrevival={VERSION}" if url.query else f"vnrevival={VERSION}"
            updated = url._replace(query=query).geturl()
            tag = "<script" + "".join(
                f' {key}="{escape(updated if key == "src" else value, quote=True)}"'
                if value is not None else f" {key}"
                for key, value in attrs
            ) + ">"
            edits.append((start, end, tag))
        html = self.html
        for start, end, replacement in sorted(edits, reverse=True):
            html = html[:start] + replacement + html[end:]
        return html.encode("utf-8")


def local_script_path(source, prefix):
    url = urlsplit(source)
    if url.scheme or url.netloc:
        return None
    path = unquote(url.path)
    if path.startswith("/") and not path.startswith(prefix):
        return None
    relative = PurePosixPath(path.removeprefix(prefix))
    if relative.parts[:1] != ("scripts",) or ".." in relative.parts or "\\" in path or "\0" in path:
        return None
    return relative


def validate_game_folder(game_root, edition):
    index = game_root / "index.html"
    if not index.is_file():
        raise ValueError("Select the extracted Syrup Town folder containing index.html")
    page = GameEntry(index.read_bytes())
    if not re.search(r"\bsyrup\s+town\b", "".join(page.title), re.IGNORECASE):
        raise ValueError("The selected index.html is not a Syrup Town game page")
    if page.head_end is None:
        raise ValueError("The Syrup Town page needs a closing head tag for the translator")

    prefix = "/syrup-town/" if edition == "web" else "/"
    for source, _, _, _ in page.scripts:
        relative = local_script_path(source, prefix)
        if relative is None:
            continue
        local = (game_root / relative).resolve()
        if local.is_relative_to(game_root) and local.is_file():
            break
    else:
        raise ValueError("The game entry page must reference a local script in its scripts folder")

    if edition == "desktop" and not any((game_root / name).is_dir() for name in ("images-webp", "images-png")):
        raise ValueError("Select the full desktop game folder with its original images-webp or images-png folder")


def build_bundle(origin, token):
    if getattr(sys, "frozen", False):
        return assemble_bundle(origin, token, ROOT / "generated")
    with tempfile.TemporaryDirectory(prefix="syrup-translator-build-") as temporary:
        generated = Path(temporary)
        for generator, config, output in (
            ("generate-languages-js.py", "languages.json", "languages.js"),
            ("generate-openai-config.py", "openai-compatible.json", "openai-config.js"),
        ):
            subprocess.run([
                sys.executable, "-B", str(UPSTREAM / generator),
                str(UPSTREAM / config), str(generated / output),
            ], check=True)
        return assemble_bundle(origin, token, generated)


def assemble_bundle(origin, token, generated):
    parts = [
        f"window.VNRevivalGameConfig = Object.freeze({json.dumps(GAME)});",
        f"window.__vnRevivalLocalBridge = {json.dumps({'baseURL': origin, 'token': token})};",
    ]
    for path in (
        UPSTREAM / "translation-core.js", generated / "languages.js", generated / "openai-config.js",
        UPSTREAM / "providers.js", UPSTREAM / "interface-presets.js", UPSTREAM / "panel-view.js",
        ROOT / "adapter.js", UPSTREAM / "translator-runtime.js",
    ):
        parts.append(path.read_text(encoding="utf-8").replace("__VERSION__", VERSION))
    return "\n".join(parts).encode("utf-8")


class SyrupBridge(LocalServiceBridge):
    def site_translation_config(self, game_slug, locale):
        if game_slug != GAME["siteSlug"]:
            raise BridgeError("site_config_invalid", "Unexpected game identifier", 400)
        if locale != "ru":
            raise BridgeError("site_config_unavailable", "This build contains the Russian glossary", 404)
        glossary = (ROOT / "glossary-ru.txt").read_text(encoding="utf-8").strip()
        return {
            "ok": True, "source": "vnrevival", "promptSource": "bundled",
            "promptVersion": "syrup-town-ru-v1", "entries": len(glossary.splitlines()),
            "systemPrompt": OPENAI_COMPATIBLE_DEFAULT_SYSTEM_PROMPT + "\n\n" + CHARACTER_PROMPT,
            "glossary": glossary,
        }

    def openai_translate(self, target, target_name, text, model, *args, **kwargs):
        # Filter before the shared bridge reads credentials or contacts the provider.
        if isinstance(model, str):
            model_name = unicodedata.normalize("NFKC", model).casefold()
            if "astra" in re.sub(r"[\W_]", "", model_name):
                raise BridgeError("openai_model_forbidden", "Astra models are disabled", 400)
        return super().openai_translate(target, target_name, text, model, *args, **kwargs)


class GameHandler(LocalServiceRequestHandler, SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    game_code_response = False
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webp": "image/webp"}

    def __init__(self, request, address, server, *, directory):
        super().__init__(request, address, server, directory=directory)

    def log_message(self, format, *args):
        if sys.stderr is not None:
            super().log_message(format, *args)

    def end_headers(self):
        if self.game_code_response:
            self.send_header("Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def valid_host(self):
        if self.headers.get("Host") == urlsplit(self.server.origin).netloc:
            return True
        self.send_error(403)
        return False

    def same_origin(self):
        return (self.headers.get("Origin", self.server.origin) == self.server.origin
                and self.headers.get("Sec-Fetch-Site", "same-origin") in {"same-origin", "none"})

    def do_GET(self):
        if not self.valid_host():
            return
        if self.path.startswith("/v1/"):
            if self.same_origin():
                super().do_GET()
            else:
                self.send_error(403)
            return
        try:
            SimpleHTTPRequestHandler.do_GET(self)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass  # Navigation can cancel in-flight media requests.

    def do_HEAD(self):
        if self.valid_host():
            SimpleHTTPRequestHandler.do_HEAD(self)

    def do_POST(self):
        if not self.valid_host():
            return
        if not self.same_origin() or not self.path.startswith("/v1/"):
            self.send_error(403)
            return
        super().do_POST()

    def do_OPTIONS(self):
        self.send_error(405)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def send_blob(self, blob, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(blob)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        return BytesIO(blob)

    def send_head(self):
        path = unquote(urlsplit(self.path).path)
        if path == BUNDLE_PATH:
            if not self.same_origin():
                self.send_error(403)
                return None
            return self.send_blob(self.server.bundle, "text/javascript; charset=utf-8")

        prefix = self.server.prefix
        if path == prefix.rstrip("/"):
            self.send_response(302)
            self.send_header("Location", prefix)
            self.end_headers()
            return None
        parts = PurePosixPath(path.removeprefix(prefix)).parts
        if not path.startswith(prefix) or any(part in {"/", ".."} or "\\" in part or "\0" in part for part in parts):
            self.send_error(404)
            return None
        relative = PurePosixPath(*parts) if parts else PurePosixPath("index.html")
        local = (self.server.game_root / relative).resolve()
        if not local.is_relative_to(self.server.game_root):
            self.send_error(404)
            return None
        if relative.as_posix() in ENTRIES and local.is_file():
            html = GameEntry(local.read_bytes()).with_translator(prefix)
            return self.send_blob(html, "text/html; charset=utf-8")
        if relative.parts[0] == "scripts" or relative.parts[0] in MEDIA_ROOTS:
            if local.is_file():
                if relative.parts[0] == "scripts" and relative.suffix.lower() in GAME_CODE_SUFFIXES:
                    self.game_code_response = True
                    del self.headers["If-Modified-Since"]
                self.path = "/" + quote(relative.as_posix())
                return super().send_head()
            if self.server.web and relative.suffix.lower() in MEDIA_SUFFIXES:
                self.send_response(302)
                self.send_header("Location", WEB_ORIGIN + quote(relative.as_posix()))
                self.end_headers()
                return None
        self.send_error(404)
        return None


def make_server(game_root, edition, port, data_dir, *, bridge_class=SyrupBridge):
    game_root = game_root.resolve()
    validate_game_folder(game_root, edition)

    token = secrets.token_hex(32)
    bridge = bridge_class(data_dir, credential_id=GAME["id"])
    handler = partial(GameHandler, directory=game_root)
    server = LocalServiceHTTPServer(("127.0.0.1", port), handler, bridge, token)
    try:
        server.game_root = game_root
        server.web = edition == "web"
        server.prefix = "/syrup-town/" if server.web else "/"
        server.origin = f"http://127.0.0.1:{server.server_port}"
        server.bundle = build_bundle(server.origin, token)
    except BaseException:
        server.server_close()
        raise
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("edition", choices=("desktop", "web"))
    parser.add_argument("game_root", nargs="?", type=Path)
    parser.add_argument("--port", type=int)
    args = parser.parse_args()
    game_root = args.game_root or ROOT.parent / "inputs/web-v14"
    if args.edition == "desktop" and args.game_root is None:
        parser.error("Provide the folder containing the full desktop game's index.html")
    port = args.port if args.port is not None else {"desktop": 37140, "web": 37141}[args.edition]
    data_dir = Path.home() / ".local" / "state" / "syrup-town-translator"
    try:
        with make_server(game_root, args.edition, port, data_dir) as server:
            print(server.origin + server.prefix, flush=True)
            server.serve_forever(poll_interval=0.25)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
