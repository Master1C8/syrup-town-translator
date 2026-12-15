"""Installed desktop launcher for the original Syrup Town v14 distribution."""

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

from launch import make_server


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
        self.folder = tk.StringVar(value=read_folder(self.settings))
        self.message = tk.StringVar(value="Choose the extracted Syrup Town v14 folder containing index.html.")
        self.address = tk.StringVar()
        window.title(APP_NAME)
        window.minsize(550, 200)
        window.protocol("WM_DELETE_WINDOW", self.close)
        window.columnconfigure(0, weight=1)

        body = ttk.Frame(window, padding=18)
        body.grid(sticky="nsew")
        body.columnconfigure(0, weight=1)
        ttk.Label(body, text="Syrup Town v14 game folder").grid(sticky="w")
        self.folder_entry = ttk.Entry(body, textvariable=self.folder, width=58)
        self.folder_entry.grid(row=1, column=0, sticky="ew", pady=(5, 12))
        self.browse = ttk.Button(body, text="Browse…", command=self.choose_folder)
        self.browse.grid(row=1, column=1, padx=(8, 0), pady=(5, 12))

        controls = ttk.Frame(body)
        controls.grid(sticky="w", columnspan=2)
        self.start_button = ttk.Button(controls, text="Start translator", command=self.toggle)
        self.start_button.pack(side="left")
        self.open_button = ttk.Button(controls, text="Open game in browser", command=self.open_game, state="disabled")
        self.open_button.pack(side="left", padx=8)
        ttk.Entry(body, textvariable=self.address, state="readonly").grid(sticky="ew", columnspan=2, pady=(12, 5))
        ttk.Label(body, textvariable=self.message, wraplength=500).grid(sticky="w", columnspan=2)
        self.folder_entry.focus_set()

    def choose_folder(self):
        folder = filedialog.askdirectory(parent=self.window, mustexist=True)
        if folder:
            self.folder.set(folder)

    def toggle(self):
        if self.server is not None:
            self.stop()
            return
        if not self.folder.get().strip():
            self.message.set("Choose the extracted Syrup Town v14 game folder.")
            return
        server = None
        try:
            folder = Path(self.folder.get()).expanduser().resolve()
            server = make_server(folder, "desktop", PORT, self.data_dir / "translator")
            remember_folder(self.settings, folder)
        except (ValueError, OSError) as error:
            if server is not None:
                server.server_close()
            self.message.set(str(error))
            return

        self.server = server
        self.worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True)
        self.worker.start()
        self.folder_entry.configure(state="readonly")
        self.browse.configure(state="disabled")
        self.start_button.configure(text="Stop translator")
        self.open_button.configure(state="normal")
        self.address.set(server.origin + server.prefix)
        self.message.set("Keep this window open while playing.")

    def open_game(self):
        if not webbrowser.open(self.address.get()):
            self.message.set("Copy the address above and open it in your browser.")

    def stop(self):
        if self.server is None:
            return
        self.server.shutdown()
        self.server.server_close()
        self.worker.join()
        self.server = self.worker = None
        self.folder_entry.configure(state="normal")
        self.browse.configure(state="normal")
        self.start_button.configure(text="Start translator")
        self.open_button.configure(state="disabled")
        self.address.set("")
        self.message.set("Translator stopped.")

    def close(self):
        self.stop()
        self.window.destroy()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game-folder", type=Path, help="Start with an extracted Syrup Town v14 folder")
    args = parser.parse_args()
    root = tk.Tk()
    launcher = DesktopLauncher(root)
    if args.game_folder is not None:
        launcher.folder.set(str(args.game_folder))
        root.after_idle(launcher.toggle)
    root.mainloop()


if __name__ == "__main__":
    main()
