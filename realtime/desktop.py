"""Installed desktop launcher for Syrup Town."""

import argparse
import json
import os
from pathlib import Path
from queue import Empty, SimpleQueue
import sys
from tempfile import NamedTemporaryFile
from threading import Thread
import tkinter as tk
from tkinter import ttk
import webbrowser

from desktop_update import update_game
from launch import GAME_ICON, make_server


PORT = 37142
APP_NAME = "Syrup Town Translator"


def user_data_dir():
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / APP_NAME
    return Path(os.environ["LOCALAPPDATA"]) / APP_NAME / "UserData"


def read_folder(file):
    try:
        folder = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    return folder if isinstance(folder, str) else ""


def remember_folder(file, folder):
    file.parent.mkdir(parents=True, exist_ok=True)
    temporary = NamedTemporaryFile(mode="w", encoding="utf-8", dir=file.parent, delete=False)
    path = Path(temporary.name)
    try:
        with temporary:
            temporary.write(json.dumps(str(folder)))
        path.replace(file)
    finally:
        path.unlink(missing_ok=True)


class DesktopLauncher:
    def __init__(self, window):
        self.window = window
        self.data_dir = user_data_dir()
        self.settings = self.data_dir / "game-folder.json"
        self.server = None
        self.worker = None
        self.updates = SimpleQueue()
        self.preparing = False
        self.transfer = None
        self.message = tk.StringVar()
        self.address = tk.StringVar()
        window.title(APP_NAME)
        if sys.platform == "win32":
            window.iconbitmap(default=str(GAME_ICON))
        window.minsize(385, 95)
        window.protocol("WM_DELETE_WINDOW", self.close)
        window.columnconfigure(0, weight=1)

        body = ttk.Frame(window, padding=18)
        body.grid(sticky="nsew")
        body.columnconfigure(0, weight=1)

        self.open_button = ttk.Button(body, text="Open game", command=self.open_game)
        self.open_button.grid(sticky="w")
        ttk.Label(body, textvariable=self.message, wraplength=345).grid(sticky="w", pady=(10, 0))
        self.progress = ttk.Progressbar(body, maximum=100)
        self.progress.grid(sticky="ew", pady=(5, 0))
        self.progress.grid_remove()
        self.address_entry = ttk.Entry(body, textvariable=self.address, state="readonly")
        self.address_entry.grid(sticky="ew", pady=(5, 0))
        self.address_entry.grid_remove()
        self.open_button.focus_set()

    def prepare(self):
        self.preparing = True
        self.open_button.grid_remove()
        self.message.set("Checking for a game update…")
        remembered = read_folder(self.settings)

        def work():
            try:
                folder = update_game(self.data_dir, Path(remembered) if remembered else None,
                                     lambda *info: self.updates.put(("progress", info)))
                self.updates.put(("ready", folder))
            except (ValueError, OSError) as error:
                self.updates.put(("error", str(error)))

        Thread(target=work, daemon=True).start()
        self.window.after(150, self.poll_update)

    def poll_update(self):
        while True:
            try:
                status, value = self.updates.get_nowait()
            except Empty:
                break
            if status == "progress":
                message, path, total = value
                self.message.set(message)
                self.transfer = (path, total) if path else None
                if path:
                    self.progress.grid()
                else:
                    self.progress.grid_remove()
                if self.window.state() == "withdrawn":
                    self.window.deiconify()
                continue
            self.preparing = False
            self.transfer = None
            self.progress.grid_remove()
            self.open_button.grid()
            if status == "ready":
                self.start(value, open_browser=True)
            else:
                self.show_error(value)
            return
        if self.transfer:
            path, total = self.transfer
            try:
                size = path.stat().st_size
                self.progress["value"] = min(100, 100 * size / total)
                if size == total:
                    self.message.set("Verifying the game download…")
            except OSError:
                self.progress["value"] = 0
        self.window.after(150, self.poll_update)

    def show_error(self, message):
        self.open_button.configure(text="Retry")
        self.message.set(message)
        self.window.deiconify()

    def start(self, folder, *, open_browser):
        server = None
        try:
            folder = folder.expanduser().resolve()
            server = make_server(folder, PORT, self.data_dir / "translator")
            if not open_browser and str(folder) != read_folder(self.settings):
                remember_folder(self.settings, folder)
        except (ValueError, OSError) as error:
            if server is not None:
                server.server_close()
            self.show_error(str(error))
            return

        self.server = server
        self.worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True)
        self.worker.start()
        self.open_button.configure(text="Open game")
        self.message.set("")
        if open_browser:
            self.open_game()

    def open_game(self):
        if self.server is None:
            self.prepare()
            return
        address = self.server.origin + "/"
        try:
            opened = webbrowser.open(address)
        except (webbrowser.Error, OSError):
            opened = False
        if opened:
            self.address_entry.grid_remove()
            self.message.set("")
            self.window.iconify()
        else:
            self.address.set(address)
            self.address_entry.grid()
            self.message.set("Open this address in your browser.")
            self.window.deiconify()

    def stop(self):
        if self.server is None:
            return
        self.server.shutdown()
        self.server.server_close()
        self.worker.join()
        self.server = self.worker = None

    def close(self):
        if self.preparing:
            self.window.iconify()
            return
        self.stop()
        self.window.destroy()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game-folder", type=Path, help="Start with an extracted Syrup Town game folder")
    args = parser.parse_args()
    root = tk.Tk()
    launcher = DesktopLauncher(root)
    if args.game_folder is not None:
        root.after_idle(lambda: launcher.start(args.game_folder, open_browser=False))
    else:
        root.withdraw()
        root.after_idle(launcher.prepare)
    root.mainloop()


if __name__ == "__main__":
    main()
