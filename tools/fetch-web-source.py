#!/usr/bin/env python3
"""Save the official desktop/mobile text dependency graph without executing it."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import re
import sys
from urllib.parse import urljoin, urlsplit
from urllib.request import urlopen

BASE = "https://noodlejacuzzi.neocities.org/syrup-town/"
PREFIX = urlsplit(BASE).path
TEXT_PATH = re.compile(
    r"""["'`]((?:scripts/|images-mp4/)[a-zA-Z0-9_./-]+\.(?:js|css|json))["'`]"""
)
ENGINE = "scripts/misc/duelist/engine/"
ENGINE_PATH = re.compile(r'''"((?:js|css)/[\w./-]+\.(?:js|css|json))"''')
CHARACTERS = "scripts/gameplay/data.story.js"
CORE_ENTRY = re.compile(r'^\s*\{index:\s*"([\w-]+)"', re.M)
COLLECTION = "scripts/items/collectables.js"
JIGGY = "scripts/items/jiggy.js"
WEBUI = "scripts/webui/webui.js"
LOADER = "scripts/misc/honeycomb/honeycomb-loader.js"
HOST = "scripts/misc/duelist/duelist-host.js"
CSS_IMPORT = re.compile(r"""@import\s+(?:url\(\s*)?["']?([^\s"');]+)""")

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("src"):
            self.paths.add(attrs["src"])
        if tag == "link" and attrs.get("rel") == "stylesheet":
            self.paths.add(attrs["href"])

def read(relative):
    with urlopen(urljoin(BASE, relative), timeout=35) as response:
        if urlsplit(response.url).netloc != urlsplit(BASE).netloc:
            raise ValueError("unexpected redirect")
        return response.read()

def dependencies(relative, text):
    found = set()
    if relative.endswith(".html"):
        page = Page()
        page.feed(text)
        found.update(page.paths)
    found.update(match.group(1) for match in TEXT_PATH.finditer(text))
    if relative == HOST:
        found.update(ENGINE + path for path in ENGINE_PATH.findall(text))
    if relative == CHARACTERS:
        core = text.split("function basicDefinitions", 1)[0]
        found.update(f"scripts/characters/{name}.js" for name in CORE_ENTRY.findall(core))
    if relative in {COLLECTION, JIGGY}:
        folder, prefix = ("collection", "cr") if relative == COLLECTION else ("jiggy", "jiggy")
        loader = re.search(r'\[([^\[\]\n]+)\]\.forEach\(function \(name\)', text)
        if not loader:
            raise ValueError(f"Dynamic loader not found in {relative}")
        names = re.findall(r'"(' + prefix + r'-[\w-]+)"', loader[1])
        found.update(f"scripts/items/{folder}/{name}.js" for name in names)
    if relative == WEBUI:
        for declaration in re.findall(r'\blibrariesList\s*=\s*\[([^\]]*)\]', text):
            found.update("scripts/webui/libraries/" + name
                         for name in re.findall(r'"([\w.-]+\.js)"', declaration))
    if relative.endswith(".css"):
        found.update(match.group(1) for match in CSS_IMPORT.finditer(text))
    for path in found:
        scope = urlsplit(urljoin(urljoin(BASE, relative), path))
        if path.startswith(("scripts/", "images-mp4/")):
            scope = urlsplit(urljoin(BASE, path))
        if scope.netloc == urlsplit(BASE).netloc and scope.path.startswith(PREFIX):
            normalized = scope.path[len(PREFIX):]
            if ".." not in PurePosixPath(normalized).parts:
                yield normalized

def main(root):
    root.mkdir(parents=True, exist_ok=True)
    queue = {"index.html", "mobile.html", LOADER}
    manifest = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        while queue:
            paths = sorted(queue)
            queue = set()
            results = {path: pool.submit(read, path) for path in paths if not (root / path).is_file()}
            scheduled = set(paths)
            for path in paths:
                target = root / path
                try:
                    data = results[path].result() if path in results else target.read_bytes()
                    text = data.decode("utf-8-sig")
                except Exception as error:
                    manifest[path] = {"error": str(error)}
                    continue
                if path in results:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(data)
                edges = sorted(set(dependencies(path, text)))
                manifest[path] = {"bytes": len(data), "sha256": sha256(data).hexdigest(), "references": edges}
                queue.update(edge for edge in edges if edge not in manifest and edge not in scheduled)

    version = re.search(r"\bvar version\s*=\s*(\d+)\b", (root / "scripts/index.js").read_text())
    if not version or version[1] != "14":
        raise SystemExit("Expected official web v14")
    (root / "web-source.json").write_text(json.dumps({"url": BASE, "version": 14, "files": manifest}, indent=2) + "\n")
    print(f"v14: {sum('bytes' in row for row in manifest.values())} files saved, "
          f"{sum('error' in row for row in manifest.values())} unresolved references")

if __name__ == "__main__":
    main(Path(sys.argv[1]))
