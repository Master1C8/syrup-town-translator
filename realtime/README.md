# Syrup Town realtime translator

## Install on macOS or Windows

1. Extract the **Syrup Town** desktop archive. Keep `index.html`, `scripts` and the original media directories together in the game folder.
2. On an Apple silicon Mac, open the `macOS-arm64.pkg` installer and authorize installation in the shared **Applications** folder. The installer opens **Syrup Town Translator** in your session once installation finishes. On Windows, run `Windows-x64-Setup.exe`, leave **Open Syrup Town** selected, and click **Finish**. Both packages bundle their own Python runtime.
3. The launcher opens the remembered game folder automatically. On Windows, that automatic launch starts the window minimized. If you are setting up the translator for the first time, click **Choose game folder…** and select the extracted folder. The launcher stays running in the background after the browser opens. Restore its window from the Dock or taskbar to reopen the game or change its folder. The translator panel in the game controls language and provider.

The installed launcher remembers the game folder and uses `http://127.0.0.1:37142/`. Use the game's export and load controls to move existing saves from another address or browser profile. Installation does not redistribute the game, edit its files, or include provider credentials.

The installed executable also accepts `--game-folder <path>` to start the translator with that extracted folder for scripted launches. Use **Open game** to open the page from the launcher in this mode. On macOS, use `open -a "/Applications/Syrup Town Translator.app" --args --game-folder <path>` with the launcher closed.

### After a game update

With translator 0.2.0 or later, select the newly extracted game folder if it moved. If the update replaced files in the same folder, reload the game page. The launcher checks the local Syrup Town HTML page, its scripts and desktop media directories. It serves current game scripts directly from disk and keeps the same browser address for existing saves and settings. A release that changes how the game lays out or renders text can require an adapter update.

### Build the installers

Use Python 3.12 with `pyinstaller==6.14.2`, and build the frozen launcher on its target operating system. Use an arm64 interpreter on macOS and an x64 interpreter on Windows. Run `python -B realtime/build_installer.py freeze <frozen-directory>` from the project root on each system. Keep the complete PyInstaller output for packaging.

The launcher's icon comes from the original `images-webp/system/ui/icon.ico` in the desktop v14 archive. The Windows builds use the ICO directly. The macOS build converts it to ICNS with the system `sips` tool.

- On macOS, run `python3 -B realtime/build_installer.py macos dist --frozen <mac-frozen-directory>` with the built-in `pkgbuild` and `productbuild` tools.
- For Windows, run `python -B realtime/build_installer.py windows dist --frozen <windows-frozen-directory>` with `makensis` from NSIS on `PATH`. The package can be compiled from the frozen Windows files on either operating system.

For a VN Revival release, freeze both apps from the same clean committed source. Verify that the exact build commit is available in the public GitHub repository configured as `origin`. Add `--site-commit <full-build-commit>` to each packaging command to wrap the installer with the root `vnrevival-release.json` manifest. Verify the final ZIP and extracted installer before uploading.

## Run from source

Run these commands from the project checkout with Python 3.9 or later. Open the printed address in a browser. Press Ctrl+C in the launcher terminal to close that local session.

```sh
# Fully extracted desktop distribution
python3 -B realtime/launch.py desktop 'extracted/realtime-v14-desktop/Syrup Town'
```

Select **Russian** in the translator panel and leave **Auto translate** enabled. Select **English** to restore source text. Drag or collapse the panel if it covers game controls.

Google Translate is the default provider. OpenAI-compatible accepts an explicitly chosen model and applies the bundled Russian glossary and character instructions. Enter credentials in the panel when required by the chosen provider. Selecting a translation language sends visible game text to the selected provider. The adapter excludes standalone player names, private save fields and editable text. A name embedded in dialogue can be included with the line.

The source launcher uses `http://127.0.0.1:37140/`. Each browser origin has its own game saves, settings and cache. Use the same address and browser profile between sessions. To import a save from the official site or another address, export and load it using the game's save menu.

The launcher attaches the translator to the local desktop game page at load time. It renders DOM text in menus, dialogue and cards. Text rendered exclusively in images, Canvas, browser dialogs or game attributes is outside this build.

## Source and verification

- The panel, queue, providers, cache, credentials, logs and cancellation come from [CoC2 Translator revision `3180aa2`](https://github.com/Master1C8/coc2-translation-mod/tree/3180aa24838b3d25c8cbe93ddc9c7b67430b9b98). `upstream/` contains the unchanged browser runtime, helper, two config generators and license. Syrup Town supplies `game.json`, DOM selectors and a loopback HTML launcher in place of the CoC2 Electron launcher.
- `glossary-ru.txt` uses all 184 audited entries from SiteForMods revision `2c3e862244385a98dea66efe7bfae8dca13cfcb9`. Three homonymous names retain both senses on one line, giving the runtime 181 matching keys. Input evidence and editorial history remain with the canonical glossary. The local bridge rejects Astra model IDs before dispatch.
- The upstream test suite passed. `npm test` in this checkout checks source extraction, the served attachment, origin and token boundaries, the glossary and the model rejection path.
- Earlier browser QA used the ChatGPT in-app browser on macOS with the original desktop v14 archive and the former web mode, both served via loopback. Both rendered the translated train choice, train narration, Honeycomb card name and live damage value 6. The displayed rule fit inside the card box in each run.
- The desktop run wrote a named Day 2 Morning save, reloaded the browser, found the same slot and loaded it. The web run wrote a Day 2 Morning save, advanced to evening and loaded the saved morning. Switching the web card to English restored `Deal 6 damage.` and switching back restored the Russian display.
- The deterministic pass in `tests/gameplay_fixture.py` exercised the real game, UI, runtime, cache and local helper with a local response fixture.
- A separate live-provider pass used Google Translate with auto-translation and Russian selected on two fresh browser origins, running translator revision `9d6ff94`. In each edition, the Russian intro choice opened the train scene, slot 2 restored Day 2 Morning after time advanced to evening, and the Honeycomb run reopened after exiting and reloading the page. Both decks showed `Удар мечом` and `Нанесите 6 единиц урона.` inside the card bounds, including after reloading the run. Google also rendered the pause-menu action `Resume` as `Резюме` in the web edition.
