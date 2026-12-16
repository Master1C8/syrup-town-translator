"""Installed desktop launcher for Syrup Town."""

import argparse
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
from threading import Thread
import tkinter as tk
from tkinter import filedialog, ttk
import webbrowser

from launch import GAME_ICON, make_server, validate_game_folder


PORT = 37142
APP_NAME = "Syrup Town Translator"
KEEP_OPEN = "Keep the launcher running while playing."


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
        self.message = tk.StringVar(value="Choose the extracted Syrup Town folder containing index.html.")
        self.address = tk.StringVar()
        window.title(APP_NAME)
        if sys.platform == "win32":
            window.iconbitmap(default=str(GAME_ICON))
        window.minsize(390, 100)
        window.protocol("WM_DELETE_WINDOW", self.close)
        window.columnconfigure(0, weight=1)

        body = ttk.Frame(window, padding=18)
        body.grid(sticky="nsew")
        body.columnconfigure(0, weight=1)

        controls = ttk.Frame(body)
        controls.grid(sticky="w")
        self.open_button = ttk.Button(controls, text="Choose game folder…", command=self.open_game)
        self.open_button.grid(row=0, column=0)
        self.change_button = ttk.Button(controls, text="Change folder…", command=self.choose_folder)
        self.change_button.grid(row=0, column=1, padx=(8, 0))
        self.change_button.grid_remove()
        ttk.Label(body, textvariable=self.message, wraplength=350).grid(sticky="w", pady=(10, 0))
        self.address_entry = ttk.Entry(body, textvariable=self.address, state="readonly")
        self.address_entry.grid(sticky="ew", pady=(5, 0))
        self.address_entry.grid_remove()
        self.open_button.focus_set()

    def choose_folder(self):
        options = {"initialdir": str(self.server.game_root.parent)} if self.server else {}
        folder = filedialog.askdirectory(parent=self.window, title="Choose Syrup Town game folder",
                                         mustexist=True, **options)
        if folder:
            self.start(Path(folder), open_browser=True)

    def start(self, folder, *, open_browser):
        server = None
        try:
            folder = folder.expanduser().resolve()
            if self.server is not None:
                if folder == self.server.game_root:
                    self.open_game()
                    return
                # Check the new selection before disconnecting the running game.
                validate_game_folder(folder)
                self.stop()
            server = make_server(folder, PORT, self.data_dir / "translator")
            if str(folder) != read_folder(self.settings):
                remember_folder(self.settings, folder)
        except (ValueError, OSError) as error:
            if server is not None:
                server.server_close()
            self.message.set(str(error))
            self.window.deiconify()
            return

        self.server = server
        self.worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True)
        self.worker.start()
        self.open_button.configure(text="Open game")
        self.change_button.grid()
        if open_browser:
            self.open_game()
        else:
            self.message.set(KEEP_OPEN)

    def open_game(self):
        if self.server is None:
            self.choose_folder()
            return
        address = self.server.origin + "/"
        try:
            opened = webbrowser.open(address)
        except (webbrowser.Error, OSError):
            opened = False
        if opened:
            self.address_entry.grid_remove()
            self.message.set(KEEP_OPEN)
            self.window.iconify()
        else:
            self.address.set(address)
            self.address_entry.grid()
            self.message.set(f"Open this address in your browser. {KEEP_OPEN}")
            self.window.deiconify()

    def stop(self):
        if self.server is None:
            return
        self.server.shutdown()
        self.server.server_close()
        self.worker.join()
        self.server = self.worker = None
        self.open_button.configure(text="Choose game folder…")
        self.change_button.grid_remove()
        self.address_entry.grid_remove()

    def close(self):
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
    elif saved_folder := read_folder(launcher.settings):
        if sys.platform == "win32":
            root.iconify()
        root.after_idle(lambda: launcher.start(Path(saved_folder), open_browser=True))
    root.mainloop()


if __name__ == "__main__":
    main()
