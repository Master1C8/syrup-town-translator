# Syrup Town realtime translator

Play Noodle Jacuzzi’s English HTML5 game through a loopback browser session with on-screen translation. See the [realtime guide](realtime/README.md) for launch commands, providers and verification. The original game files and generated exports are local inputs and outputs.

The [desktop installers](realtime/README.md#install-on-macos-or-windows) bundle the launcher and translator for macOS on Apple silicon and Windows x64. They use an extracted desktop copy of Syrup Town and accept game updates that retain the supported HTML layout.

The developer's [v14 release post](https://subscribestar.art/posts/2819594) links the complete desktop archive, the upgrade archive and the Android APK. The complete WEBP desktop archive is 1,171,792,475 bytes. The [official web build](https://noodlejacuzzi.neocities.org/syrup-town/) identifies itself as v14 in `scripts/index.js`.

## Reproduce the export

Run from the checkout using Node.js with npm, Python 3 for the optional web-source capture, and a RAR5-capable archive reader for the desktop package.

```sh
npm ci --ignore-scripts
node tools/download.mjs download
archive_sha=$(node tools/download.mjs verify)
```

The downloader saves the complete desktop package under `inputs/`, verifies its published size and MEGA file MAC, and prints SHA-256. The active transfer uses an exclusive `.part` filename. Keep any failed partial download for diagnosis. The `verify` mode accepts a separate path if needed.

The desktop input helper validates archive entry types, paths and sizes, inventories the full package, and extracts its text-bearing source and bundled fonts to a new directory. The extractor verifies the game version from the preserved source without running it.

```sh
python3 -B tools/desktop-input.py 'inputs/Syrup Town v14 WEBP.rar' inputs/desktop-v14 "$archive_sha"
npm run extract -- 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop
npm run extract -- 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop --verify
```

For the web edition, use the same extractor and keep the two builds' receipts separate.

```sh
python3 -B tools/fetch-web-source.py inputs/web-v14
npm run extract -- inputs/web-v14 extracted/v14-web
npm run extract -- inputs/web-v14 extracted/v14-web --verify
```

The web capture downloads HTML, JavaScript and linked CSS directly from the developer site. It follows page definitions, the pinned Honeycomb and Duelist loaders, the registered character roster, the collection/jigsaw modules and the WebUI libraries. Parent paths, HTTP failures and per-file SHA-256 are recorded in `web-source.json`. Game images, audio and video live in the full desktop package.

## Export files

| File | Contents |
| --- | --- |
| `player-text.txt` | Readable English export grouped by source file, with line and column references |
| `player-text.jsonl` | Same export as structured occurrences with exact source spans, available scene/day context and inline protection markers |
| `javascript-literals.jsonl` | String and template AST inventory, including raw source and interpolation expressions |
| `preserve-exactly.jsonl` | Identified command arguments, IDs, conditions, resources, comparison operands and English Duelist rule grammar |
| `needs-review.jsonl` | Strings with unresolved visibility, role, reachability or mixed HTML/JavaScript semantics |
| `manifest.json` | File inventory, hashes, per-surface counts and parse/coverage status |
| `special-scenes.json` | Bound evidence and verification cases for the language-dependent surfaces identified so far |

Occurrence IDs are reproducible on the pinned game source. They contain relative file path and half-open UTF-16 offsets, so they are scoped to its exact version and bytes. The verifier checks each original slice and compares the complete regenerated exports byte-for-byte. A new source version needs a new export and ID reconciliation.

The current extractor distinguishes the click handler and the label in `writeFunction`, and reserves actual scene codenames. Regenerate the desktop and web exports and catalogs with the current checkout before building a new overlay. A classification change can alter the exported rows while the manifest fingerprint stays the same. Use fresh export directories when retaining earlier test receipts.

## Asset and text boundaries

- Syrup Town combines plain HTML, JavaScript DOM/UI strings and a scene language interpreted by `scripts/gameplay/scenewriting.js`. Main scene blocks are in `encounters.js` and the separately loaded character files. Even when two lines match in English, their source occurrences and branches are kept separately.
- The 2026 calendar uses `nnn2026-days.js` and a separate scene interpreter in `duelist-host.js`, including saved choice IDs and duel branches. The bundled Duelist card engine consumes some English as executable rules. The registered grammar is protected.
- Honeycomb Catacombs uses structured card/character/effect tables and generated descriptions. WebUI carries string libraries for image-prompt generation. Strings with unknown display or internal behavior remain review candidates.
- The web snapshot is a source capture. Asset binaries and image generation metadata require the desktop package for complete inventory. Baked text in images, card faces and any audio/video text is outside this static string export. The original binary assets and generated metadata stay unchanged.
- The packaged font files include separate body, title and decorative faces. Static character-map checks can identify missing glyphs in those files. Browser fallback, line layout and shaping need separate renderer tests.
- The [artwork audit](docs/artwork-review.md) and [renderer evidence](docs/renderer-feasibility.md) record earlier research against the pinned source. The realtime translator reads the rendered DOM.
