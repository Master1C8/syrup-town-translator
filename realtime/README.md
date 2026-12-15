# Syrup Town v14 realtime translator

Run these commands from the project checkout with Python 3.9 or later. Open the printed address in a browser. Press Ctrl+C in the launcher terminal to close that local session.

```sh
# Fully extracted original v14 WEBP distribution
python3 -B realtime/launch.py desktop 'extracted/realtime-v14-desktop/Syrup Town'

# Captured official web v14 scripts under inputs/web-v14
python3 -B realtime/launch.py web
```

Select **Russian** in the translator panel and leave **Auto translate** enabled. Select **English** to restore source text. Drag or collapse the panel if it covers game controls.

Google Translate is the default provider. OpenAI-compatible accepts an explicitly chosen model and applies the bundled Russian glossary and character instructions. Enter credentials in the panel when required by the chosen provider. Selecting a translation language sends visible game text to the selected provider. The adapter excludes standalone player names, private save fields and editable text. A name embedded in dialogue can be included with the line.

The desktop and web modes use `127.0.0.1` on ports `37140` and `37141`. Each browser origin has its own game saves, settings and cache. Use the same address and browser profile between sessions. To import a save from the official site or a file launch, export and load it using the game's existing save menu.

The launcher attaches the translator to the served game page at load time. It renders DOM text in menus, dialogue and cards. Text rendered exclusively in images, Canvas, browser dialogs or game attributes is outside this build. The web mode uses the pinned v14 text capture and redirects uncaptured media to the official asset origin.

## Source and verification

- The panel, queue, providers, cache, credentials, logs and cancellation come from [CoC2 Translator revision `3180aa2`](https://github.com/Master1C8/coc2-translation-mod/tree/3180aa24838b3d25c8cbe93ddc9c7b67430b9b98). `upstream/` contains the unchanged browser runtime, helper, two config generators and license. Syrup Town supplies `game.json`, DOM selectors and a loopback HTML launcher in place of the CoC2 Electron launcher.
- `glossary-ru.txt` uses all 184 audited entries from SiteForMods revision `2c3e862244385a98dea66efe7bfae8dca13cfcb9`. Three homonymous names retain both senses on one line, giving the runtime 181 matching keys. Input evidence and editorial history remain with the canonical glossary. The local bridge rejects Astra model IDs before dispatch.
- The upstream test suite passed. `npm test` in this checkout checks source extraction, the served attachment, origin and token boundaries, the glossary and the model rejection path.
- Browser QA used the ChatGPT in-app browser on macOS with the original desktop v14 archive and the captured official web v14 entry point, both served via loopback. Both rendered the translated train choice, train narration, Honeycomb card name and live damage value 6. The displayed rule fit inside the card box in each run.
- The desktop run wrote a named Day 2 Morning save, reloaded the browser, found the same slot and loaded it. The web run wrote a Day 2 Morning save, advanced to evening and loaded the saved morning. Switching the web card to English restored `Deal 6 damage.` and switching back restored the Russian display.
- The deterministic pass in `tests/gameplay_fixture.py` exercised the real game, UI, runtime, cache and local helper with a local response fixture.
- A separate live-provider pass used Google Translate with auto-translation and Russian selected on two fresh browser origins, running translator revision `9d6ff94`. In each edition, the Russian intro choice opened the train scene, slot 2 restored Day 2 Morning after time advanced to evening, and the Honeycomb run reopened after exiting and reloading the page. Both decks showed `Удар мечом` and `Нанесите 6 единиц урона.` inside the card bounds, including after reloading the run. Google also rendered the pause-menu action `Resume` as `Резюме` in the web edition.
