"""Serve the actual game for browser QA using a deterministic local provider response."""

import argparse
import json
from pathlib import Path
import re
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from launch import SyrupBridge, make_server  # noqa: E402

MODEL = "syrup-qa-fixture"
TEXT = {
    "Honeycomb Catacombs": "Сотовые катакомбы",
    "All Aboard - Start the Game": "В вагон — начать игру",
    "The rhythmic noises of the train have taken on a relaxing white noise as you relax in your seat. It's been a lonely ride...":
        "Мерный стук колёс убаюкивает. Поездка выдалась одинокой…",
    "SAVE/LOAD": "СОХРАНЕНИЕ И ЗАГРУЗКА",
    "Pass the time": "Скоротать время",
    "New Run": "Новый поход",
    "Sword Strike": "Удар мечом",
}


class NoKey:
    backend = "test"

    def get(self):
        return None


class FixtureBridge(SyrupBridge):
    def _credential_store(self, base_url):
        return NoKey()

    def _request_json(self, connection, path, body=None, timeout=15):
        if path == "/models":
            return {"data": [{"id": MODEL}]}
        assert path == "/chat/completions" and body["model"] == MODEL
        source = body["messages"][-1]["content"]
        for english, russian in TEXT.items():
            source = source.replace(english, russian)
        source = re.sub(r"Deal (\d+) damage\.", r"Наносит \1 урона.", source)
        return {"choices": [{"message": {"content": json.dumps({"translation": source})}, "finish_reason": "stop"}]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("edition", choices=("desktop", "web"))
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="syrup-realtime-test-") as data_dir:
        with make_server(args.root, args.edition, 0, Path(data_dir), bridge_class=FixtureBridge) as server:
            settings = json.dumps({
                "language": "en", "provider": "openai-compatible", "openAICompatiblePreset": "custom",
                "openAICompatibleBaseURL": server.origin + "/fixture", "openAICompatibleModel": MODEL,
            })
            server.bundle = (
                "if (!localStorage.getItem('vnrevival.syrup-town.settings.v2')) "
                f"localStorage.setItem('vnrevival.syrup-town.settings.v2', {json.dumps(settings)});\n"
            ).encode() + server.bundle
            print(server.origin + server.prefix, flush=True)
            server.serve_forever(poll_interval=0.25)


if __name__ == "__main__":
    main()
