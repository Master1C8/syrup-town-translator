# Syrup Town v14 source extraction

This checkout contains the download and extraction recipe for Noodle Jacuzzi's English HTML5/JavaScript game. The original game and generated exports are local inputs and outputs.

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

The current extractor distinguishes the click handler and the label in `writeFunction`, reserves actual scene codenames, and recognizes the reviewed reward and Diggy scene data. Regenerate the desktop and web exports and catalogs with the current checkout before building a new overlay. Classification changes can invalidate exports and catalog fingerprints. Use fresh export directories when retaining earlier test receipts.

## Asset and text boundaries

- Syrup Town combines plain HTML, JavaScript DOM/UI strings and a scene language interpreted by `scripts/gameplay/scenewriting.js`. Main scene blocks are in `encounters.js` and the separately loaded character files. Even when two lines match in English, their source occurrences and branches are kept separately.
- The 2026 calendar uses `nnn2026-days.js` and a separate scene interpreter in `duelist-host.js`, including saved choice IDs and duel branches. The bundled Duelist card engine consumes some English as executable rules. The registered grammar is protected.
- Honeycomb Catacombs uses structured card/character/effect tables and generated descriptions. WebUI carries string libraries for image-prompt generation. Strings with unknown display or internal behavior remain review candidates.
- The web snapshot is a source capture. Asset binaries and image generation metadata require the desktop package for complete inventory. Baked text in images, card faces and any audio/video text is outside this static string export. The original binary assets and generated metadata stay unchanged.
- The packaged font files include separate body, title and decorative faces. Static character-map checks can identify missing glyphs in those files. Browser fallback, line layout and shaping need separate renderer tests.
- Extraction is provisional as a translation input. Review candidates, rendering, pronunciation/grammar bindings, asset text and executable descriptions require further checks. Reinsertion, gameplay and visual testing were not run.

## Build a localization overlay

Use Node.js 22 or later. The localization tool reads the verified v14 source snapshot and extraction above. A single pack contains the authored text for one locale. The build writes a separate directory containing only the changed files and a verification receipt.

```sh
npm run localize -- catalog 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop extracted/desktop-catalog.json
npm run localize -- inventory 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop extracted/desktop-inventory.json
npm run localize -- check 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop path/to/locale-pack.json
npm run localize -- build 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop path/to/locale-pack.json extracted/locale-overlay
npm run localize -- verify 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop path/to/locale-pack.json extracted/locale-overlay
npm test
```

For the web snapshot, use `inputs/web-v14` and `extracted/v14-web` consistently. Each catalog includes its edition and fingerprints. Packs for the desktop and web snapshots must reference the matching catalog. The build needs a new output directory and its existing parent. The extraction and source trees are read-only inputs.

The `check` command validates text packs by applying the same reinsertion, syntax and protected-span checks in memory. It prints the source and pack fingerprints and the counts of selected entries, affected text files and protected spans.

A pack uses this structure. Copy the generated catalog's entire `source` object and use exact occurrence IDs from that same catalog.

```json
{
  "schemaVersion": 1,
  "source": {
    "edition": "desktop-v14",
    "manifestSha256": "<catalog value>",
    "catalogSha256": "<catalog value>"
  },
  "locale": "fr",
  "entries": [
    {
      "id": "<catalog occurrence ID>",
      "text": ["<authored text for the first editable piece>"]
    }
  ]
}
```

Provide one string for each nonblank `text` piece in order. The tool inserts the catalog's `fixed` pieces in place, including original markup and recognized substitutions such as the player name. An omitted occurrence keeps its original English. Exact no-op values emit no replacement file. To use an overlay for an authorized local runtime trial, take a separate full copy of the matching original game and compare the listed `originalSha256` values with its files. Merge only the files listed in `localization-receipt.json` at their original relative paths. The receipt is for verification and can stay with the overlay.

### Player agreement in scenes

A scene entry can use `forms` in place of its top-level `text` array. Scene transition labels and achievement descriptions can also use these forms when their original display goes through the scene renderer. Supply both `masc` and `fem`. Each form has the usual `text` array and a `grammar` array in the order listed by the entry's `playerFormTokens`. Use `grammar: []` for a scene without such tokens. A grammar slot can be an empty string when the surrounding prose supplies the agreement.

For a line with one editable piece followed by `*him`, a Russian entry can use these forms.

```json
{
  "id": "<catalog occurrence ID>",
  "forms": {
    "masc": { "text": ["Скажи"], "grammar": ["ему"] },
    "fem": { "text": ["Скажи"], "grammar": ["ей"] }
  }
}
```

The renderer selects the form from the existing save. The original tokens still pass through the stock substitutions, and `*Master` and `*master` display the saved nickname when present. Applicable pronoun tokens follow the stock pronoun setting. The catalog's fixed tags, ordinary name substitutions, and surrounding scene commands keep their source bytes.

The 25 stock Duelist tutorial scripts use `duelist-tutorial:` entries for their spoken lines and choice labels. The separate Duelist scene renderer expands their text after the original parser handles expressions, card cues, conditions and choice destinations. The original cast and tutorial triggers determine when the lines appear.

### Inventory and Duelist bindings

The inventory report enumerates patchable, protected and unresolved text by occurrence ID, source path and exact span. It binds the 12,796 desktop archive paths to the verified archive inventory and reports counts by disposition. Paths marked `asset-review` include raster images, vector graphics, audio and miscellaneous files. The web report covers its source capture and records the absence of a complete asset inventory for that edition.

### Browser dialogs

The 34 `browser-dialog:` messages cover save import and compatibility warnings, mod installation and draft notices, editor deletion warnings, and Duelist confirmations for duels, decks and sound settings. Duelist's two existing save-confirmation entries keep their original catalog IDs. Each message keeps its paragraph breaks. Translators may move numbered placeholders without changing their required quantities. The overlay evaluates the original arguments once in source order, using the same JavaScript string conversions. It preserves the dialog method, confirmation result and the action guarded by it.

The `{commandN}` placeholders preserve the command examples and script-path formatting that appear in these dialogs. Their values expand from the original expressions. The mod editor's existing orphan-scene check chooses between the normal deletion confirmation and the warning about an attached scene.

Both editions verified a 32-entry browser dialog pack and an 8,459-entry combined pack, with 24 texture replacements on desktop. The focused overlays preserve 18 interpolation expressions and the surrounding dialog call sites byte for byte. No-op packs emitted zero files. Removing a command placeholder or using a stale catalog failed before output. Native dialog interactions remain unverified in the game.

The 24 `mod-notice:` entries supply six plural forms each for cleared mod data, missing save dependencies, assigned expression images and skipped files. The active locale selects a form from the actual array length. The formatter uses the locale's `other` entry when the selected category is missing, then falls back to the stock message if both entries are absent. Keep each listed `{count}` or `{list}` placeholder. Lists contain the original mod names or filenames in their original order.

Both editions verified the 26-entry mod notice and editor confirmation pack and an 8,485-entry combined overlay. The desktop build included 24 texture replacements. Static comparison verified the four stock notice expressions and the surrounding storage and deletion logic. Malformed and stale packs failed before output. In-game import and editing remain unverified.

### Stock items, wardrobe and collection

Each edition has 734 `inventory-display:` entries for stock items and collectables, garments and named variants, preset outfits, shop categories, seller copy, museum descriptions and collection headings. A shared entry can cover matching definitions in several source files. Item names derived from Diggy's treasure text use the original name and item ID at lookup time.

The inventory, shop, wardrobe, collection and Diggy displays use aliases scoped to the original ID and exact value. The save data, item-use arguments, prices, filter keys, unlock conditions and Diggy template interpolations retain their original values. Wardrobe search accepts both the original and the localized name. Supported source tags and substitutions such as `SET` stay fixed. Translated text is escaped when inserted into HTML.

The inventory classifies stock category fields as protected keys. These values drive the inventory and shop filters, collectible families and wardrobe slots. Display labels such as the shop category names have their own entries.

Stock offer copy uses the seller ID, offer ID and exact wording. If a sale inherits its item text, the item or clothing translation supplies the display wording. Collection set and group headings are localized in the drawers, card binder, Diggy and tier lists. The renderer fills a jiggy description's `SET` placeholder with the localized heading. The original set names still control grouping, selection, completion checks and tier-list save keys.

Both editions verified a 155-entry shop and collection pack, a 5,081-entry combined pack and a full-catalog no-op. Stale packs and packs with injected item markup failed before output. In-game purchases, collection selection and rendering remain unverified.

### Achievements and character logbook

Each edition has 206 `character-display:` entries. They cover the names and descriptions of 37 stock achievements and the final displayed titles and bodies of 76 stock logbook entries. Variants for the same character share a binding when the exact original title or body repeats.

The display lookup uses the original character ID, achievement ID where applicable, field and exact text. It runs after the existing eligibility and branch checks. The source character tables retain unlock conditions, save IDs, image commands and their original references. Name substitutions and `<br>` breaks stay fixed. The bindings fall back to the original copy when an exact match is absent.

Both editions passed byte-for-byte verification with a 206-entry character pack and a 5,287-entry combined pack. The character pack changed only `scripts/menus/trophies.js` and `scripts/menus/logbook.js`. Full-catalog no-op overlays changed zero files. Stale packs and added character substitutions failed before output. In-game unlocks, branching and rendering remain unverified.

### Town navigation and encounter labels

Each v14 edition has 193 `town-navigation:` entries for stock place names, doors and exits, encounter captions and alternate names, the home shortcut, and map encounter prefixes. The same museum labels appear on exterior and interior routes. Duplicate entries share a binding when their destination and exact label match. Location names, scene IDs, click targets, requirements, character substitutions and saved shortcuts keep their canonical values.

The shortcut format has a `{location}` placeholder. The map encounter format has `{location}` and `{encounter}`, both required exactly once. The order and surrounding prose are editable. Aliases are resolved at display time against the exact original value. The existing route selection, completion crowns, encounter eligibility and map ordering apply before the relevant label is drawn.

Both editions verified the 193-entry navigation pack and a 6,674-entry combined pack. Full-catalog no-op packs emitted zero files. A malformed map format and a stale pack were rejected before output. A synthetic route fixture checked that the displayed caption can move ahead of its location while the original route ID and scene ID reach the renderer. In-game route selection and layout remain unverified.

### Scene transitions and section headings

Each edition has 182 `scene-transition:` entries covering the labels of 593 literal `trans` and `mtrans` commands. Commands with the same type, target and exact label share a binding. The inventory records all 593 display occurrences as well as the original protected command spans. The stock interpreter evaluates requirements, resolves the original target and prepares the click action. The overlay supplies the translated label at the call to the button renderer. Existing formatting and character substitutions stay in place.

The same lookup covers 30 scripted choices, adding 20 catalog entries and reusing an existing Fox reward entry. It covers the Fox requirement lists, Tink's item and artifact choices, direct title and inventory buttons, the jiggy completion button, and both mod-thumbnail states. The default cancel label has its own entry. The original tables, item keys, conditional expressions and generated commands remain byte-for-byte intact. The renderer matches a display label against its command, original handler or target, and exact source wording.

Both editions verified the 20-entry scripted-choice pack and the 8,505-entry combined overlay. The desktop build included 24 texture replacements. Comparing the emitted interpreter with the source confirmed that the localized label calls are its only changes in the focused overlay. Full-catalog no-op packs emitted zero files. A changed codename and a stale pack were rejected before output. In-game route and button behavior remain unverified.

Three `scene-fragment-label:` entries cover the purchase confirmation's Continue button and the mod editor's Author Name and New Character's Codename fields. The overlay edits only their display spans. The original shop handler, input IDs, interpolated values, and surrounding markup are protected. The remaining command fragments resolved to known dispatch, flag, shortcut, portrait, resource, form, and diagnostic source. Each is recorded as protected with its reason. Both editions now have zero unresolved rows in the `scene-unresolved-command` category. Other dialogue and narration categories still contain rows for review.

The three-label overlay recovered the original bytes around every label on both editions. Both editions verified the combined 8,583-entry pack, with 24 desktop texture replacements, and produced empty full-catalog no-op overlays. Multiline label input and a stale pack were rejected before output. The purchase and mod form checks remain unrun in-game.

Another 66 entries cover literal `special` headings and notifications. They use the existing scene text renderer. The `special` command and its display style stay in place.

A static pack with all 248 new bindings verified for both editions. A combined pack with 6,922 text entries and all 20 desktop texture bindings passed desktop verification. Web verification covered the same number of text entries. Full-catalog no-op packs emitted zero files, and injected codenames and stale packs failed before output. In-game route selection and heading layout remain unverified.

### Dual-speaker scenes and inline symbols

The scene catalog adds 43 dialogue lines and 27 narration lines. The dialogue entries include eight literal dual-speaker captions. The original scene parser reads the same speaker IDs, portraits, colors and emotion directives before the shared speech renderer expands the localized text. Hearts, HTML entities, markup and codenames keep their original source spelling. Symbol-only heart lines have protected inventory records, and the three existing heart-and-punctuation entries retain their IDs.

Both editions verified the 70-entry prose pack and an 8,575-entry combined overlay with 24 desktop texture replacements. The prose pack inserted 103 placeholders at the reviewed display spans. Full-catalog no-op packs emitted no game files. Packs with missing text parts or stale catalogs failed before output. Dual-speaker portrayal and progression remain unverified in-game.

### Scene messages with live counts

The five `dynamic-scene:` entries cover the money-limit dialogue, the gallery unlock count, the mod content totals, and two grotto counts. Use each listed `{argN}` exactly once. The catalog identifies each operand, and the translation can place the values in the order its grammar requires. The mod summary retains its fixed line break. The money-limit and mod-summary entries supersede the former leading fragments, which link to the complete messages in the inventory.

The original JavaScript still computes and converts every value in the same order. The scene interpreter receives the original command, and the display formatter inserts the results into the localized line. The focused overlay round trips recover the original source bytes in all four files on both editions. Both editions verified the 8,580-entry combined pack, including 24 desktop texture replacements, and emitted zero game files for full-catalog no-op packs. A duplicated operand and stale catalog were rejected before output. The checks covered the static overlay and a synthetic renderer fixture. In-game rendering and other mixed scene lines still require review.

### Reviewed dialogue and narration

Eleven reviewed lines use the same catalog IDs as their source occurrences. The narrator's mode notice, calendar narration, and several dialogue lines retain their HTML and speaker commands. The mod tutorial keeps the literal `sp foxf; emotion sparkle;` example. The imported mod name, author, and dungeon encounter name stay in their original interpolation slots so the scene parser receives the original values. The new-character confirmation uses `dynamic-scene:new-character-codename` with one movable `{arg1}`. The existing character editor validates that value as a lowercase identifier.

Both editions verified the 12-entry pack and the 8,595-entry combined overlay, including 24 desktop texture replacements. The focused audit compared every neighboring source byte in eight scene files. Full-catalog no-op packs emitted zero game files, and a missing codename placeholder and stale catalog were rejected before output. In-game rendering and progression remain unverified.

### Grotto room names and Orb clues

The catalog includes 25 stock Grotto room names under `town-navigation:` and nine Orb clue titles under `grotto-event-title:`. Room names use the shared location display lookup, including the Grotto progress bar. The Orb matches the event key and original wording, then expands the localized title through the scene renderer. An edited or modded title falls back to its original wording. The stock records, gallery checks, event loops and interpolation bytes remain intact.

Both editions verified the 34-entry Grotto overlay and the 8,629-entry combined pack, including 24 desktop texture replacements. The focused audit recovered the Grotto source byte for byte and confirmed that the scene dialogue, narration and command-fragment categories have zero unresolved rows. Full-catalog no-op packs emitted zero game files. A title containing new markup and a stale pack were rejected before output. Broader inventory review and in-game Grotto progression remain open.

### Gathering encounter narration

The 32 `gathering-line:` entries cover encounters with a named character while hunting, gathering or fishing, plus the shared bonus-item message. Each complete sentence replaces the old leading fragment in the catalog. Use `{character}` exactly once, anywhere in the translated sentence. The overlay preserves the original `characterTarget.index` expression, its `F` suffix and the scene commands. The original codename resolver supplies the name, and the final formatter inserts it into the HTML-escaped translation.

Both editions verified all 32 gathering entries and a combined pack with 7,672 text entries. The desktop pack also included 22 texture replacements. Restoring the original wording in the focused overlays recovered the entire gathering source byte for byte. In-game narration and progression remain unverified.

### Digging reward messages

The 25 `diggy-reward:` entries cover chest headings, treasure-trove notes, stamina notices, wardrobe finds and new-jiggy messages. Counts use the pack locale's number format. For entries with plural forms, the display selects the locale's category from the actual count, then falls back to the translated `other` form or the original wording. Keep the catalog's `{count}` and `{item}` placeholders where listed. The single-garment notice can reuse an inventory or outfit alias.

One stamina text fragment is replaced by a complete message. The original HTML structure, reward grants, item IDs, count expressions and scene commands keep their stock values. `special` and `player happy` messages still pass through the scene interpreter. The final display inserts the localized text after command parsing.

Both editions verified the 25-entry reward pack and a combined pack with 7,696 text entries. The desktop pack included 22 texture replacements. The focused overlay preserves all nine stock expressions byte for byte. A fixture covered Arabic plural selection, missing translations, escaped text and unchanged grant calls. Digging progression and rendering remain unverified in-game.

### Alternate speaker names

Each edition exposes eight `speaker-label:` entries covering 23 active scene occurrences. Repeated labels share a binding when both the actor and original label match. The adapter applies the localized name after portrait resolution, preserving the actor ID, color, emotion and image references. Seven anonymous `???` labels and the editable Angelica name input are preserved as authored. A nested `emotion` and `altName` sequence now exposes its dialogue separately while retaining the original directives.

Both editions verified the nine new entries and a combined overlay with 7,260 text entries. The desktop pack also verified all 22 image replacements. Full-catalog no-op packs emitted zero changed files. Dialogue nameplates, including the Royalty layout, remain unverified in-game.

### Advent Calendar credits

The final credits expose 30 lines with editable wording and one scoped continue prompt. Twelve cast lines consist entirely of character substitutions and fixed attribution. The pack preserves contributor handles, character codes, the title year, inline emphasis and credit delimiters. Headings receive plain text, while the original role and free-text layouts retain their markup. The builder rejects new role or heading delimiters in translations.

Both editions verified the 31 new entries and a combined pack with 7,291 text entries. The desktop pack also included all 22 image bindings. Full-catalog no-op packs emitted zero changed files. Localized overlays enable direction and wrapping rules for credits, including normal letter spacing for Arabic, Persian, Hindi and Thai headings. Native-size readability and the roll-to-continue sequence remain unverified.

### Free Duel menus and Calendar choices

Twenty-two additional entries cover fixed labels in the deck picker, deck reveal and opponent screens. Deck keys, unlock checks and callback arguments keep their canonical values. When either deletion caption is translated, confirmation uses state scoped to that button. The first tap arms it and the next tap calls the original deletion callback with the same deck key.

The stock deck picker and reveal use 31 `free-duel-deck:` entries for authored names and blurbs. Nine decks inherit their names from the existing card-name entries. Source resolution follows the Calendar entry and the prebuilt overrides in their original order. Display aliases match the exact stock deck and source value, so player decks and mod decks retain their own names and blurbs. Card lists, cover references, creator credits and saved deck names stay canonical.

Both editions verified a 40-entry test pack for all stock deck names and authored blurbs, plus a 7,371-entry combined pack with all 22 texture replacements on desktop. A full no-op pack emitted zero changed files. Runtime deck rendering remains unverified.

Calendar episode names use the stock episode records. The calendar screen formats the default day label with a reorderable `{day}` placeholder and locale-formatted number. Explicit episode labels, saved day keys, date gates and requirements retain their original values. Known Duelist UI text sinks also expose the literal labels used by the deck builder, duel menus, episodes, shop and visible notices. Synthetic overlays verified on both v14 editions, and the desktop calendar rendered the localized default day and episode titles.

### Standalone Duelist deck browser

The browser exposes 78 display messages and reuses the Free Duel and card bindings for 18 prebuilt deck names and five blurbs. The alias is applied to the browser view record shared by the tiles, showcase and card-list window. The underlying prebuilt record remains canonical, including its reference, creator and card list. Player and mod deck names stay as authored. The five dictionary fields used to identify the starter deck or generate persisted names are protected.

Both editions verified the 101-entry browser probe and a combined pack with 7,449 text entries. The desktop pack included all 22 texture bindings. Full-catalog no-op packs emitted zero files. A missing count placeholder and a stale catalog were rejected before writing output. In-game browsing, copy behavior and native-size rendering remain unverified.

### Duelist menus and How to Play

The catalog adds 111 entries for the title screen, options, Mods, volume controls, card-picking prompts and How to Play. The five help paragraphs adapted for touch have separate `.phone` entries. A desktop-only translation retains the original touch wording on phones until the phone entry is supplied. Help values such as `{life}` and `{mana}` still come from the original tuning tables. Text-size preference keys and the English phone word table are protected.

Both editions verified a combined pack with 7,560 text entries, plus all 22 texture replacements on desktop. Full no-op packs emitted zero changed files. Injected markup, changed placeholders and stale packs were rejected before output. The synthetic help fixture exercised desktop and phone text selection. Readability and interactions on real desktop and phone stages remain unverified.

Twenty-six `calendar-format:` entries cover five generated Free Duel display expressions. Win counts and deck availability use the pack locale’s plural rules. Deck availability selects the plural form from the total number of decks. Translated formats use locale-aware number formatting and accept the listed placeholders exactly once in any order. If the locale’s category is absent, the renderer uses the translated `other` form when supplied and otherwise displays the stock text. The opponent name is supplied by the existing lookup. Both editions verified all 26 formats in a combined pack with 7,340 text entries, including all 22 texture bindings on desktop. Duplicate placeholders and stale packs failed before output.

The three Day 7 starter labels remain editable. Four Calendar labels that consist entirely of character-name substitutions are explicitly protected, together with the existing branch targets. They continue to resolve through the original character-name lookup.

Both editions verified a combined pack with 7,314 text entries. The desktop pack also included all 22 texture bindings. A synthetic button fixture verified separate confirmation state for two deck keys even when their localized captions were identical. Full no-op packs emitted zero changed files, and incomplete and stale packs failed before output. In-game screen layout and the deletion workflow remain unverified.

### Mailbox and release notes

Each edition exposes six `mailbox-subject:` entries from the active stock mailbox table. Saved read flags, eligibility checks and scene destinations use the original mail IDs. The overlay applies a display alias to the generated transition button, and the unread notification uses the regular scene-text binding.

The mailbox and title-screen history share 320 `changelog-line:` entries covering all nine text releases from v7 through v14. The overlay supplies localized lines after the original renderer chooses the title, heading and paragraph styles. The original version keys, image paths, version prefixes, bullet markers, heading colons and quoted cheat phrases are preserved. The v14 artwork title and the mod-support letter caption have desktop texture bindings. Earlier release artwork remains under review.

The older inline history uses the generated HTML bindings. Eleven historical headings retain their exact version prefixes and keep their existing catalog IDs. Three additional entries expose the prose around quoted cheat inputs. The quoted phrases stay in their original source spans. The nine calls to the newer history renderer also retain their literal version arguments. Translators should regenerate older packs against the current catalog for these fixed pieces.

Both editions verified the 326-entry mailbox and release-note pack, a combined pack with 7,248 text entries, and a full-catalog no-op pack. The desktop combined pack included all 20 texture bindings. Added substitutions and stale packs failed before writing overlays. Mailbox progression and in-game release-note rendering remain unverified.

A later check verified all 14 older-history bindings on both editions alongside the previous synthetic pack, for 7,251 selected text entries and 22 desktop images. Full-catalog no-op packs emitted zero changed files. A missing editable piece and a stale catalog were rejected before output.

### Scrapbook and generation sidecars

Ten `scrapbook-ui:` entries cover the scrapbook selection label, save notifications, missing notes, detail controls and the magazine page's accessible save label. Existing HTML bindings cover the window title and empty state. The scrapbook reads stock image notes from `scripts/misc/image-list.js` and renders them verbatim as text. Both editions record all 3,329 image keys and 3,329 generation prompts as protected spans with stable IDs. The image paths double as save keys and existence checks. The prompts preserve the original generation instructions.

The archive's image text sidecars are preserved as production metadata. The stock game's scrapbook reads the generated JavaScript index, while the mod loader imports sidecars from user-provided mod packages. Each desktop sidecar with a matching index key links to that protected record by ID. Of the 5,353 image text sidecars, 2,793 match the runtime field exactly, 394 match after trimming, 132 differ and 2,034 have no matching key. The discrepancy report records a SHA-256 for every raw sidecar, including the 13 SVGs and three music notes. SVGs still require a lettering review.

Reproduce the comparison after verifying the archive with `node tools/download.mjs verify`. Use a fresh extraction directory.

```sh
audit=extracted/desktop-sidecar-comparison
mkdir "$audit"
node -e 'for (const file of require("./inputs/desktop-v14/archive-inventory.json").files) if (file.family === "media-sidecar") console.log("Syrup Town/" + file.path)' > "$audit/paths.txt"
tar --no-same-owner --no-same-permissions -xf 'inputs/Syrup Town v14 WEBP.rar' -C "$audit" -T "$audit/paths.txt"
node tools/audit-media-sidecars.mjs inputs/desktop-v14/archive-inventory.json 'inputs/desktop-v14/Syrup Town' "$audit/Syrup Town" "$audit/comparison.json"
shasum -a 256 "$audit/comparison.json"
```

The expected comparison digest is `5af5369f43e8a3cd625e20c0b0a5d7847923b514eaf52f179c7ee8e17b2a7071`. Both editions verified the 10 scrapbook entries on their own and in a 5,297-entry combined pack. The desktop pack also verified with one synthetic image replacement. Attempts to translate a protected prompt and use a previous catalog fingerprint failed before output. In-game scrapbook interaction and rendering remain unverified.

### Generated HTML labels

The adapter parses HTML assembled at `innerHTML` and `insertAdjacentHTML` call sites and in the reviewed Honeycomb title and compendium builders. The catalog marks added entries with `context.generatedHtml`. It maps visible text and approved display attributes to their original JavaScript spans. Runtime expressions and markup keep their source bytes. An HTML span shared across conditional alternatives is editable only when it has the same display meaning wherever that span appears. Strings with ambiguous placement or text spread across multiple dynamic chunks remain for review.

Each edition gained 343 entries, including Save/Load controls, changelog copy, collection prompts, and Honeycomb title buttons. The changelog's 21 cheat descriptions are editable. Their exact input prefixes are separately protected, including case and punctuation. The overlay rejects packs targeting a protected cheat key. Both editions passed full-catalog no-op checks and byte-for-byte verification with all 343 new entries and a 5,640-entry combined pack. The synthetic labels exercised quotes, angle brackets, ampersands, backticks and interpolation syntax. In-game display and interaction remain unverified.

### Duelist combat log

The live combat log reuses the existing card-name, authored rule, generated rule and trigger translations. It applies aliases only in the display formatter. The original visibility checks control when the viewer can read a card, and effect deduplication compares the original text even when localizations coincide. A chosen option uses the alias for the exact original option at the recorded index. The new `duelist-log:owner` entry controls how an opponent's name appears in possessive phrases around `{name}`. The original English rules and replay export paths remain intact.

Both editions verified a scoped 13-entry pack and a combined pack with 7,561 text entries and 22 desktop texture replacements. A synthetic log fixture checked hidden effects, duplicate events and distinct events with identical translated prose. Full-catalog no-op packs emitted zero changed files. A duplicated owner placeholder and a stale pack failed before output. Live duel and replay presentation remain unverified.

The duel animations and Choose One menu reuse the same aliases. Reveal banners, animation name tags and effect toasts use the display text. The Choose One menu still returns the original option index, preview card code and availability. When the overlay patches the choice toast, it suppresses a face-down opponent choice, matching the combat log and card information panel. Animation test names and executable rule arguments retain their original values. These bindings add no catalog entries. Synthetic fixtures cover the display and visibility conditions. In-game rendering and interaction still require runtime verification.

### Duelist animation messages

The 24 `duelist-animation:` entries cover 28 playback locations, including the opening banner, equipment and transformation messages, clash captions, and choice toasts. Each template can reorder named placeholders such as `{from}` and `{to}`. The builder checks their exact multiplicities and uses the original expressions to supply their display values. Thirteen additional `duelist-ui:` dictionary entries cover hand changes, life costs, and other animation labels. `countdown.turnsLeft` still needs locale-aware plurals.

Four `: ` string literals used as toast separators are part of the corresponding message templates. That inventory correction applies only to the reviewed `disabled`, `fired`, `countdown` and `chose` calls. It leaves event keys and the animation test table intact.

Both editions verified a 37-entry pack and a combined pack with 7,598 text entries. The desktop pack included 22 texture replacements. Full-catalog no-op packs produced zero changed files. A synthetic fixture checked placeholder reordering and preserved nested display values. Live animation rendering remains unverified.

### Duelist event messages

The 42 `duelist-event:` entries cover combat notifications, Sin Cage captions, and refusals for Redraw and Bound Demon. The animation renderer, combat log and duel controls read aliases from a display lookup. Translate `yours` and `foe` independently. An omitted variant falls back to its original wording. The builder checks the exact placeholder counts in each variant.

The English `DL.S.events` table and `engine/record.js` remain byte-exact. The duel record stores those messages in each action's `result` array for JSON export and report generation. Its source inventory rows are marked protected for that reason. The overlay keeps the event identifiers, visibility conditions and interpolation arguments in the UI calls.

Both editions verified the 42-entry event pack and a combined pack with 7,640 text entries. The desktop pack also included 22 texture replacements. The no-op packs produced zero changed files. Live delivery of the notifications remains unverified.

### Duelist display bindings

Duelist's combat log, card-face diagnostics, phone help and selected HUD and replay messages use `duelist-ui:<dictionary-key>` IDs. Translate each message in one string. The catalog lists its required format placeholders, including duplicates. The builder permits reordering them and verifies the exact same set and multiplicities before writing an overlay. It preserves the source's leading and trailing whitespace for labels used in concatenation.

The source at `engine/js/core/strings.js` feeds the combat log through `ui/log.js`, the card-face diagnostics through `ui/faces.js`, the phone help through `ui/dom.js` and the standalone deck browser through `ui/decks.js`. The rule parser still reads the original English definitions and matches `rulesWords` exactly. The catalog includes 654 name occurrences from literal stock card registrations. Each entry carries its card code. A pack supplies a visual alias for the card's placeholder art, detail heading and alternate face. The localized lookup lives in the HTML/Canvas presentation path. It leaves the canonical name, card code, art links, rule strings, and save values in their original files. Dynamically constructed card definitions and other consumers such as the combat log and quoted names in card text need separate bindings.

A changed card label also enables whole-run measurement and drawing on the Canvas face. The adapter uses native Canvas letter spacing when available, and lets the browser choose direction from each label. Placeholder names wrap on word boundaries with grapheme fallback for an oversized word where `Intl.Segmenter` is available. The HTML placeholder permits emergency wrapping and uses automatic direction. The Canvas fallback keeps an intact text run and uses the game's space-based wrap when segmentation is unavailable. Synthetic packs were built and verified for both editions, with changed files limited to the two presentation scripts. No-op card labels emitted no game files.

Calendar choice labels use a plain-text replacement for the branch with an explicit `>` target. The host still parses and records the original block names in `duelistHost.picks`, then sends the label to a button that displays text through `textContent`. Options whose label also serves as the branch key are excluded.

### Duelist authored card rules

Each edition has 875 `duelist-card-rule:` entries across 432 cards. These cover static authored lines and fields from card registrations and the Magica table, including labels, passives, equipment text and choice bullets. Provide one string per editable `text` piece. Quoted card names, original placeholder tokens and the separators that identify a label or bullet are fixed pieces.

The card reader, its `rulesWords` lookups and the original card definitions use the English source. The card panel, detail window and related-card rows look up translations after the source parts have been built and the game has determined highlights, disabled effects and reminders. Each authored replacement requires an exact part or field match for that card code. Authored granted lines are looked up by the giver's card code and exact source field.

On both editions, the combined static probe exercised all 872 entries alongside the 654 Duelist card names and 2,397 Honeycomb entries. The overlay preserved the reader and card data files, reproduced byte for byte, and left the full-catalog no-op pack with zero game-file changes. Injected quote tokens and stale packs were rejected before output. In-game rule display and progression are unverified.

### Duelist submitted card titles and rules

Both editions expose 189 bundled card titles as `duelist-submitted-card:<deck>:<cardId>:name`. The card renderer and duel messages match the generated card code and the original title before displaying a translation. The host uses the original names for cover selection, and the rule reader uses them to identify cards that reference each other. The entire `player-decks.js` table stays byte-identical, including the 189 picture keys and 186 nonempty creator art notes. The stock duel loads the pictures and keeps the creator notes outside the registered card.

The catalog also exposes 354 compiled display parts from 188 cards as `duelist-submitted-card:<deck>:<cardId>:rule:<line>:<part>`. They use the same display lookup and protected quoted references as authored card rules. The catalog matches the original part after the stock fixer normalizes it. One v14 phrase uses the verified normalized cost wording. Recipe and Cook lines still feed their original registration, including the recipe-only card.

The stock compiler registered all 189 designs on both editions and produced the same 354 part keys as the catalog. A combined 363-entry overlay verified on both editions. Full-catalog no-op packs emitted zero files. The submission table, reader, fixer, and creator were unchanged. A local HTTP Free Duel on each edition displayed localized rules for a submitted card after opening its hand panel. The browser used a disposable Day 15 progress fixture to open Free Duel.

### Duelist generated effect sentences

Each edition has 149 `duelist-effect:` entries across 123 effect verbs. Translate each complete template and retain every listed `{argN}` exactly once. The catalog lists the original operand expressions. A translation can reorder the resulting values, including quantities and source-formatted phrases.

The effect formatter evaluates the original operands once and returns the same English sentences. The renderer keeps localized candidates alongside their exact English card parts, including supported sentences joined under one trigger. Compiled parts retain their original effect indexes. A modifier that changes the captured sentence, conflicting candidates, or an operand that would need an extra object conversion can leave the original wording on screen.

The same adapter covers 51 generated passive and aura templates, 84 exact trigger or passive labels, and the attribution tooltip. Granted effects and flags use the generated text attached to their display parts. Their source attribution, original rules, highlighting and effect positions stay intact.

The combined static probe selected 4,211 entries on each edition, including all 200 generated sentence templates. The verifier rebuilt identical overlay bytes, full-catalog no-op packs emitted zero game files, and stale packs or missing operands failed before output. Synthetic fixtures exercised shared trigger lines, compiled effect indexes, operand evaluation and rules granted by another card. In-game acceptance remains unrun.

### Duelist rules reminders

The catalog adds 109 `duelist-reminder:` entries for keyword headings and explanations, trigger explanations and explicit trigger headings, and supertype explanations. Enter one string per editable piece. Paragraph separators, emphasis delimiters and quoted references stay in their original positions.

The card panel and detail window select, merge and filter reminders using the original English keys, match patterns and rules. The renderer looks up display headings and text after that selection. The Mechanics tab uses the localized reminder where the original explanation identifies it unambiguously. Searching and inserting a rule into the card editor still use the original English text.

On both editions, a reminder-only pack produced just the card and creator presentation files. The combined static probe selected 4,320 entries, reproduced the same bytes, and produced zero game files for a full-catalog no-op. A stale pack and a pack with added emphasis markup were rejected before output. In-game layout and progression remain unverified.

### Duelist composite and qualified triggers

Each edition adds 27 `duelist-trigger-form:` entries for qualified and counted triggers, including turn ownership, counter thresholds, card filters and several special trigger forms. Preserve every listed placeholder exactly once. A translated inner phrase flows through the original surrounding template when a pack omits the outer translation. Combined triggers use the pack locale's disjunction formatting when a constituent label is translated and the runtime supplies `Intl.ListFormat`.

The original English label still controls effect grouping and rule parsing. The card display and its linked reminder heading use the localized label when the original part matches. Trigger keys and effect indexes stay unchanged. Some operands still carry English vocabulary from deeper helpers, including certain target and count phrases.

The 4,347-entry combined probe and full-catalog no-op verified on both editions. A separate pack selected only the turn-ownership template, and synthetic tests covered composition through an omitted outer template, a German disjunction, and unchanged original trigger keys and effect indexes. A missing placeholder or stale pack failed before output. Actual rendering and progression remain unverified.

### Honeycomb generated card descriptions

The catalog includes 167 complete message branches across 119 Honeycomb effect descriptors. These entries have `honeycomb-effect:<effect>:<branch>` IDs. Each entry accepts one complete authored string. The catalog lists `placeholders` and the corresponding `operandSources`. Use every placeholder exactly once. Values may be reordered, for example `{arg2}: {arg1}.`. The script obtains those values from the game's original arithmetic, conditional branches and formatting. A single message can cover several extracted literal fragments, so the inventory counts its source rows separately.

The stock `cardShowsDigit` combat check and `cardKeywordArray` tooltip discovery read `honeycomb.cardText`. The adapter preserves that English result and applies localized phrases only inside `cardTextMarkup`, within the proven generated block and before the existing HTML-escaping step. It uses the same formatted operands, including live amount markers. Exact matches are required after the stock layout pass. Ambiguous, overlapping and transformed matches retain their original display text. The observed duplicate `gatherLust` registration follows the game's first-match definition lookup.

Synthetic packs covered all 167 message branches on both editions. The builder verified exact protected spans and reproduced output bytes. A separate mock exercised branch selection, operand order, arithmetic and display-only replacement, including a hand-authored note with the same wording. Other subject and keyword vocabulary remains open. Live number styling and keyword highlights still require in-game comparison.

Twenty-six `:variant:` entries give translators a complete sentence for each of 13 embedded branch pairs. They cover wording such as front or back rank, summon side, run-long health changes, and whether a summoned card has Exhaust. The selected branch supplies the wording formerly represented by one operand. Use each placeholder listed for the variant exactly once. A selected variant overrides the generic message for that branch, and branches without a selected variant keep the generic translation or original wording.

Both editions verified the 26-entry variant pack and the combined 8,655-entry pack, including 24 desktop texture replacements. Full-catalog no-op packs emitted zero game files. A wrong operand and a stale catalog were rejected before output. The focused audit compared the executable Honeycomb resolver and predicate functions byte for byte. In-game display remains unverified.

Ten additional variants cover sentences that begin with a conditional phrase, including current and maximum resources, debuff counts and stacks, cleansing scope, and resource gains and losses. The formatter captures the original branch and value operands in their evaluation order. The source inventory protects arguments to the amount preview, subject, target and keyword helpers. The format strings returned to combat and the original helper arguments remain byte-for-byte intact.

Both editions verified the ten-entry pack and the 8,665-entry combined overlay, including 24 desktop texture replacements. The focused overlay preserves all 275 resolver and predicate functions. Full-catalog no-op packs emitted zero game files. An incorrect placeholder and a stale catalog were rejected before output.

The 23 `honeycomb-fragment:` entries cover wording assembled inside larger descriptors, including possessives, damage multipliers, status transfers, and the Otherwise clause. The formatter keeps the original surrounding spaces and matches the localized phrase within the original descriptor output. When a parent sentence is also translated, an unambiguous phrase travels with its captured operand. Existing descriptor IDs and English return values are preserved.

Both editions verified the focused fragment pack and the combined 8,688-entry overlay, including 24 desktop texture replacements. The static audit compared all 275 Honeycomb resolver and predicate functions byte for byte. Full-catalog no-op packs emitted zero game files. A duplicated operand and a stale catalog were rejected before output. In-game comparison remains unrun.

Eight `honeycomb-list:` entries cover random status choices, matching card types, summoned enemies and groups, transformation rarities, and enemy-kind conditions. Each entry takes one `{left}` and one `{right}`. For enumerations, `Intl.ListFormat` supplies the locale's punctuation between earlier items and the pack supplies the join before the final item. The card-type list applies its authored connector between each pair of items. The original join and return values still drive card logic. Lists with fewer than two items retain their original formatting.

Both editions verified the eight list entries and the combined 8,696-entry pack, including 24 desktop texture replacements. Full-catalog no-op packs emitted zero game files. A repeated list placeholder and a stale catalog were rejected before output. The focused audit preserved all 275 Honeycomb resolver and predicate functions byte for byte. In-game list rendering remains unverified.

Another 26 entries cover mathematical ranges and fallbacks, temporary-health formulas, movement, and draw filters. The temporary-health drain descriptions retain the original whitespace cleanup and apply it to captured values before rendering the localized sentence. Their operands are evaluated in the original order. The inventory links the English copulas in the compressed condition list to the existing localized clause list, and it protects the second `gatherLust` definition whose descriptor is shadowed by the first registration.

Both editions verified the focused pack and the 8,722-entry combined overlay, including 24 desktop texture replacements. The focused audit preserved the whitespace cleanup calls and all 275 resolver and predicate functions byte for byte. Full-catalog no-op packs emitted zero game files. An unknown placeholder and a stale catalog were rejected before output. In-game formula layout remains unverified.

The final three generated-description fragments map to the gold-only chest sentence, the overheated-card list, and the Exhaust keyword heading. The catalog adds seven `honeycomb-keyword-line:` labels. A card's first keyword line is localized after the stock formatter has sorted and highlighted the English terms. The tooltip heading uses the same label when both the keyword ID and original name match. The stock keyword names, card text, and keyword discovery logic remain intact.

Both editions verified the nine-entry focused pack and the 8,731-entry combined overlay, including 24 desktop texture replacements. The generated-description category now has zero unresolved source rows. Full-catalog no-op packs emitted zero game files, and packs containing injected heading markup or a stale catalog were rejected before output. This closes that inventory category. The other text and asset categories and in-game rendering still require verification.

### Honeycomb value and target wording

The catalog adds 44 generated value and per-unit phrases, 18 singular and plural collection labels, and three subject phrases. Value descriptors and collection keys retain their original data and return values. During card display, the formatter collects localized phrases from each descriptor call. An outer effect template can reorder those phrases with its existing `{argN}` placeholders. If the effect template is omitted, the formatter applies unambiguous phrase translations to the original effect text.

Nested phrases are matched against the original output. A phrase moves with the outer template only when it matches entirely inside a captured operand. The formatter leaves ambiguous matches alone. Custom labels still have separate wording to reconcile.

Both editions verified the 65-entry vocabulary pack and a combined pack with 7,761 text entries. The desktop pack included 22 texture replacements. A fixture checked nested translations with and without an outer effect translation and compared the English values returned to the game. In-game card rendering remains unverified.

### Honeycomb conditions and requirements

The catalog exposes condition descriptors from the main effects and tag tables, templates for comparisons, inversion, effect gates and ability requirements, and 13 comparison and health-share terms. The localized text composes with the original condition, effect and value descriptions. Ability requirement rows, card offer notes and event choice reasons use the display formatter. The condition tests, inversion flags, eligibility checks and original comparison tables keep their source values.

Both editions verified the 64-entry condition pack and a combined pack with 7,825 text entries. The desktop pack included 22 texture replacements. A fixture checked nested comparisons, inversion, effect gates and the unchanged pass or fail result. In-game requirement and choice rendering remains unverified.

`honeycomb-condition-list:anyOf` and `honeycomb-condition-list:allOf` accept one `{conditions}` placeholder. The locale's list formatter supplies the conjunction or disjunction. The display keeps nested groups distinct and expands the stock shared-predicate shortcut into complete clauses so each clause can use its own translation. Tests cover repeated English clauses with distinct translations and preserve the stock result when a clause supplies no wording.

Four `honeycomb-condition-grammar:` entries cover separate subject forms for the minimum-value and status checks. The former `honeycomb-condition:compare:describe:1` is replaced by the two minimum-value forms. The original predicates, join expressions and comparison operands remain in the source.

Both editions verified the six-entry pack and a combined pack with 7,830 text entries. The desktop pack included 22 texture replacements. The focused overlay preserves all 44 predicate functions in the effects source byte for byte. In-game rendering remains unverified.

### Honeycomb target labels and aiming

The 226 `honeycomb-target:` entries cover target names, subjects and badges from both teams' perspectives. Existing `honeycomb-group-target:` entries now also supply target objects in ordinary effect descriptions. Four target phrase templates control the placement of `{target}` with or without a preposition. A translated grouped effect recipe still supplies its own preposition. The stock target definitions, team vocabulary, eligibility rules and `{name}` substitution for event subjects remain intact.

The 16 `honeycomb-aim:` entries cover the ability and default movement prompts, combat refusals and the fallback message. An ability prompt retains its `{ability}` placeholder. Authored movement instructions keep their original dispatch and take precedence over the default wording. The aliases change the message presented to the player while preserving the selected target, pending aim descriptor and refusal reason key.

Both editions verified the 246-entry target and aiming pack and a combined pack with 8,076 text entries. The desktop pack included 22 texture replacements. Static comparison confirmed that the target registries, resolution functions, team vocabulary and refusal mappings were byte-for-byte intact. In-game targeting and card layout remain unverified.

### Honeycomb status text

The catalog adds 124 status names and retains the existing IDs for all 146 status descriptions. The other 22 names reuse their existing `honeycomb-group-status:` entries, which also supply ordinary card descriptions and status displays. Keep the exact number placeholders, such as `{damagePerStack}`. The localized description uses the original status formatter, including numeric overrides supplied by equipped items.

Status aliases appear in generated card text, status and keyword panels, party status rows, battle logs, forecast tooltips and the compendium's starting-status list. Card highlights use the translated name where present. The original status registry, status IDs, hooks, numeric fields and keyword discovery remain intact.

Both editions verified a 292-entry status pack and an 8,200-entry combined pack. The desktop combined pack also replaced 22 textures. Static comparison confirmed byte-for-byte equality of the original status registry and number formatter. No-op packs emitted no game files. Invalid names, changed description placeholders, a stale catalog and a protected registry ID were rejected before output. Status rendering in the game remains unverified.

### Honeycomb forecast causes

The catalog adds 32 ability names, seven character names, 74 enemy names including the four tutorial enemies, and six fallback cause labels. Forecast tooltips reuse the card and status translations and select the remaining aliases by definition ID and original wording. Ability names also appear in the combat menu, tooltips, battle log and team builder.

Repeated causes fold using their original names and chance flags. The tooltip displays the alias for the first cause in each folded group. Separate original names stay on separate lines even if a pack translates them identically. Amounts, sorting, damage keys and forecast computation keep their original values. The title screen opens the Quality Lab through `debugActionArray`, and the lab's replay records the source labels through `qualityScreen.noteBeat`. The content warning report uses the source terms and prints to the developer console from `warnings.runOnce`.

Both editions verified a 119-entry forecast pack and an 8,319-entry combined pack, with 22 texture replacements in the desktop build. Full-catalog no-op packs emitted zero game files. Markup in a fallback label and a stale catalog were rejected before output. The forecast tooltips still need in-game verification.

### Honeycomb character and enemy displays

The same 81 character and enemy entries supply battle stage and portrait labels, the party and team roster, battle log names, gallery captions, bestiary labels, scout and boss previews, and selected event and equipment displays. Aliases are scoped by definition kind, ID and exact original wording. The battle log keeps its duplicate numbering by entity key. Bestiary order, encounter discovery gates, gallery unlocks and portrait asset resolution use the original definitions and IDs.

Both editions verified the 81-entry name pack and the 8,319-entry combined pack. The desktop combined pack again included 22 texture replacements. The catalog matched the previous revision exactly. A static comparison confirmed that the canonical entity lookup, bestiary ordering and gallery page records retained their original implementations. In-game display and progression checks remain pending.

### Honeycomb enemy intent conditions

The catalog has 107 `honeycomb-intent-rule:` templates for enemy intent conditions. They cover statuses and tags, enemy kinds, position, past moves, health and Lust thresholds, turn limits, filtered fighter counts, and card-pile counts. Name slots reuse the matching entity, status and card aliases. Quantities and joined clauses use the pack locale. A nested conjunction inside a disjunction, or vice versa, retains visible grouping.

The game still checks which move can be used and supplies the original rule, first-turn classification and timing limits. The overlay supplies a localized clause inside the existing priority or conditional tooltip. A filtered count distinguishes the group being counted from the fighter tested against each part of the condition. A card-pile filter keeps the exact `nameContains` key, including `Flurry`. The original English clause remains available when the pack is missing a required entry or a condition has an unsupported shape.

The source audit read both enemy tables as syntax trees, resolved literal condition data and shared references, and fed the data to the display formatter with fixture lookups. All 85 conditions in the main stock enemy lists produced a clause with a complete template set. Both editions verified the 107-entry intent pack and an 8,427-entry combined pack, including 24 texture replacements on desktop. Static comparison confirmed exact equality of enemy definitions, AI move selection and the five original intent-rule blocks. Full-catalog no-op packs emitted zero files. Packs missing a count placeholder or using a stale catalog failed before output. The bestiary and combat tooltip flows remain unverified in-game.

### Honeycomb grouped card effects

The catalog contains seven grouped sentence and list-item templates, 66 target phrases scoped to the acting side, and 22 debuff names. Group templates expose named slots for the original damage, effects list and target. The game decides when consecutive effects share a target and keeps the original grouping count. The adapter formats the card display and the selected previews below using the original live amounts, temporary status flags and target wording. The original amount markers survive for the existing highlight renderer.

A localized sentence joins list items with `Intl.ListFormat` in the pack's locale. The English sentence and list assembly provide the default for vocabulary-only overlays. An absent or unmatched term uses the game's source wording. A context with no named target has its own sentence template. The standard no-translation fallback also applies where the browser lacks the required list formatter or the grouped phrase cannot be located safely inside the card display.

The combined static probe exercised 921 grouped, generated and hand-authored entries on both source snapshots and verified a byte-identical rebuild. A synthetic test covered a grouped damage hit, Lust and a temporary status, including live number markers and a named target. It checked the canonical English result and the original group count independently from the localized text.

### Honeycomb hand-authored card text

The catalog adds 659 authored messages across 462 player, enemy and tutorial card definitions, including five enemy intent notes. Base and upgrade text is keyed by the card ID, field and exact source value. Identical wording reused in the same card's variants shares one entry. A different card with the same wording gets its own entry. Dynamic text with no exact recorded source match, such as a changed vial or overheated override, uses the game's normal text.

Use one target string for each editable line. Keep the exact placeholder quantities across the complete message, including numeric modifiers such as `{damage:9}`, dynamic totals such as `{live:0}`, and status-holder references such as `{holderOf:admired}`. Their order can change. The renderer uses the original live-value formatter on the localized text and retains the English structural keyword line from the canonical output. The underlying card fields and original English computation still serve game rules and keyword lookup. Intent notes are replaced only at the original note boundary.

The four Beauty Seeker cards with `{holderOf:admired}` reuse the existing entity alias for the first living status holder. The catalog adds one fallback label for `admired.holderWord`, used before anyone holds the status. Display expansion works with either the source card body or its translation and uses the pack locale when the fallback starts a sentence. Generated summon, promotion, named target and party-join descriptions also reuse entity aliases in their display text. Their underlying description functions still return canonical English to callers outside a display.

Both editions verified separate fallback-only, entity-only, and 86-entry combined probes, plus an 8,320-entry overlay with 22 desktop texture replacements. A pack that changed `{holderOf:admired}` to another status was rejected before output. Native card layout and live progression remain unverified.

On each edition, a combined synthetic pack selected all 659 authored messages and all 167 generated branches. The reproduced overlays matched byte for byte and emitted only the Honeycomb presentation hooks and generated-message instrumentation. No-op packs emitted no game files. A negative probe rejected a missing token before creating an overlay. A synthetic runtime fixture exercised an upgraded card, token and Exhaust headers, changed live values and an independent note. The fixture supplies no game rendering or font evidence.

### Honeycomb card names

Each edition has 841 `honeycomb-card-name:` entries for the authored player, enemy, and tutorial card names, including explicit upgrade names. The display lookup uses the card ID and exact original name. It supplies card headings, art alternative text, and selected combat log, deck review and tooltip labels. The original name fields stay available to rules and filters. Six names keep the exact visible `Flurry` substring used by a draw-pile condition. Explicit upgrade `+` suffixes stay fixed.

Translated headings use the game's one-line scale range and its configured wrapped size. Their mounted fit checks use the same observer lifecycle as translated card rules. Forecast tooltips also use the card aliases. Other rules that assemble card names still need reconciliation. Both editions passed an 841-entry name-only check and a 6,481-entry combined check. Name-only overlays contain no game card definition files.

### Honeycomb progression trees

The catalog adds 659 names and descriptions for progression nodes, Design Review slots, and earlier versions of redesigned nodes. The tree, tooltip, locked-route notice, refund notice, and Design Review use these entries. Each display lookup matches the original field and the node or slot ID. The Design Review still groups nodes using the original records. The tree can split a long unspaced translated label at a locale-aware boundary when the browser provides `Intl.Segmenter`.

Both editions verified the focused progression pack and the combined 9,390-entry overlay, including 24 desktop texture replacements. The focused overlay leaves the character definitions, progression rules and save-state files byte for byte intact. Full-catalog no-op packs emitted zero game files. New markup and stale catalogs were rejected before output. Purchase, refund, and tree layout remain unverified in-game.

The 27 progression interface entries include XP prices, rank summaries, refund notices, refusal reasons, and six labels extracted from generated HTML. Use each listed placeholder once. Translations can reorder the values, and the original expressions still evaluate once in their original order. Refusal translations match both the original reason key and its original wording. The purchase, refund, reset, and pathfinding functions remain byte-for-byte intact.

Both editions verified the 27-entry interface pack and the combined 9,417-entry overlay, including 24 desktop texture replacements. Full-catalog no-op packs emitted zero game files. A repeated placeholder and a stale catalog were rejected before output.

The route hint now uses `honeycomb-progression-message:route:` entries for the six plural categories. Each form takes one `{count}` placeholder. The locale selects the form and number formatting. If a form is absent, the formatter uses the pack's `other` form when available, then the original English sentence. Stock pathfinding and the step-count expression remain in place. The same update adds Design Review captions and progression fallback labels.

Both editions verified the 15-entry route and review pack and the combined 9,432-entry overlay, including 24 desktop texture replacements. Full-catalog no-op packs emitted zero game files. A repeated route placeholder and a stale catalog were rejected before output. The tests cover Arabic plural selection and the English fallback in a synthetic renderer. In-game progression remains unverified.

### Honeycomb abilities, events and dialogue

Each edition has 781 `honeycomb-preview:` entries for authored ability descriptions, events and choices, campfire options and dialogue. These include the tutorial, map events and the Lust event table. IDs bind the exact English value to the corresponding ability, event, dialogue position, choice or campfire option. Base and Broken variants can carry separate wording. Provide one string per editable piece and retain the exact multiplicity of placeholders such as `{name}`, `{percent}` and `{text}`. Original line breaks and supported rich-text tags are fixed pieces.

Event titles, image alt text, page bodies, choice messages, narration and speaker labels use the localized value at display time. The renderer chooses a speaker's portrait using the original name. Old and new saves carry the original result or lead prose. When the screen draws that prose, it looks up the exact saved text within the event or campfire scope. The existing formatter still fills event variables. Generated ability descriptions, map previews, chance outcomes and the combat picker use the existing effect and grouped vocabulary in their display calls. Function-authored rest previews and progression overrides still need review.

Synthetic fixtures checked display output alongside the original choice records and effect return values and exercised a serialized result, page-leading prose, portrait matching and fixed emphasis tags.

### Honeycomb tooltips and descriptions

The same adapter covers all 278 dictionary messages and 180 descriptions from the status, mechanic and keyword tables on each edition. The dictionary keeps its original keys, fallback lookups and singular or plural selection. The display formatter looks up localized wording before filling the original values, so a translation can reorder its placeholders. Status and mechanic descriptions still use the game's current numeric fields and modifiers. The relic defeat message uses the localized text in the overlay and the original text in combat state.

Static verification covered protected source equality, deterministic rebuilds, full-catalog no-op packs and rejection of a stale catalog or a missing status placeholder before output.

### Honeycomb artifacts and equipment

Each edition has 237 entries for the names and descriptions of 93 relics and 24 pieces of equipment, including three standalone drawbacks. Five additional drawbacks already appear in their relic descriptions and share that entry. Keep that wording in the translated description when the catalog context has `includesDrawback`.

Inventory, party, equipment, shop, reward, item choice, compendium and tooltip screens look up item text at their display calls. The original item index, unlock state, icon, price, sort order and drawback suppression still drive the game. A priced choice retains the original numeric suffix. Other embedded references, such as an item name used as an argument in an effect description, may still show the original name.

The combined synthetic probe selected 2,397 Honeycomb entries on each edition. The verifier rebuilt the same overlay bytes, and full-catalog no-op packs emitted zero game files. Stale packs and injected item markup failed before overlay creation. In-game progression, rendering and fonts remain unverified.

### Honeycomb encounters, card options and outfits

Each edition adds 292 entries across encounter titles, card option prompts, names and descriptions, generated choice-list wording, and outfit names and descriptions. Encounter aliases feed the enemy sheet and generated fight descriptions. Option aliases appear in the choice overlay and battle log. Generated lists accept `{count}` and `{options}` and format their alternatives in the pack locale when a list template is supplied. Choice targets, effects, original description return values and saved combat-log records retain their canonical data.

The outfit descriptions expose each stock hover link as a `{termN}` placeholder. The catalog records its source wording, tooltip kind and original target key. Each placeholder must appear once per original occurrence. The translator may move it within or between bullets. A changed original description or link target leaves the stock rendering in place.

Both v14 editions verified the combined 772-entry synthetic overlay byte for byte. Full-catalog no-op packs yielded zero changed files. The desktop game served over loopback HTTP displayed `QA Default` with three translated outfit bullets. After the campfire and a treasure node, the enemy sheet showed `QA Loose Spores` over two Sporeling enemies. Option lists and linked outfit descriptions also have focused automated tests.

The shared vocabulary adds 26 entries for card types and tags, relic rarity labels, and resources. Card ribbons and deck filters read the same type alias, and card text measures the visible type label for its line-fit estimate. Generated descriptions resolve type and resource aliases after the canonical names are selected. The stock type and tag keys continue to drive deck filtering. Static renderer probes checked original filter IDs and counts and both singular and plural resource labels. The 980-entry overlay reproduced byte for byte on both editions. Full originals again yielded zero changed files.

The inventories protect 72 design-table entries across `archetypeArray`, `cardUpgradeKindArray` and `cardKindArray`. Outfit weighting uses archetype keys, and the outfit descriptions supply their player-facing copy. The warning code validates upgrade kind IDs. The two stock card-kind consumers read the offerable and grantable flags.

### Desktop texture replacements

The media registry binds 48 images to the verified v14 desktop archive. They include menu labels, title art, two End Turn plaques, five JPEG style cards, guide images, release-note artwork and collectible lettering. It records the original file hash, format, mode, dimensions, frame count, decoded alpha where present, metadata hashes and known display consumers. Where the registry gives editable rectangles, the builder verifies all decoded pixels outside them. The artwork audit records the scan and the scope of the visual review. [Media registry](docs/media-bindings.json) · [Artwork audit](docs/artwork-review.md)

Desktop packs can add two optional fields, with replacement files stored relative to the pack. Generate a fresh desktop inventory to obtain `assets.mediaBindingsSha256`; file hashes are SHA-256 of the replacement bytes.

```json
{
  "mediaBindingsSha256": "<fingerprint from the desktop inventory>",
  "images": [{
    "path": "images-webp/system/ui/buttonNew.webp",
    "file": "images/new-button.webp",
    "sha256": "<replacement SHA-256>"
  }]
}
```

Supply these alongside the normal pack fields. Use an empty `entries` array for an image-only pack. Image validation requires Python 3 and Pillow with support for the original format. The builder verifies the bytes inside the declared path, checks decoded geometry, color mode, alpha and metadata, and emits the replacement at the game's original path. For WebP assets with protected pixels, encode losslessly and preserve RGB under transparent pixels. In Pillow use `image.save(path, "WEBP", lossless=True, exact=True)`. JPEG style-card replacements must stay RGB JPEG and retain the original geometry and metadata. Their artwork needs visual review because the asset binding covers the whole image. An exact original replacement emits no file. The matching visual state pairs include New and Continue on different save states and Sound and Hush when audio is toggled. The current web source capture has no verified texture originals.

The desktop static probe combined all 22 image bindings with 7,248 synthetic text entries and passed byte-for-byte overlay verification. A full-catalog pack with all 22 original images produced an empty overlay. For the v14 poster and mod-support letter, a one-channel edit inside a caption rectangle passed and an edit outside failed before output. The poster also rejected changed RGB under transparent pixels despite matching alpha. Earlier probes checked the same caption boundary for both editor guides and validated protected Explorer pixels, a preserved diagram target, format, dimensions, mode, alpha and declared hashes.

### Static feasibility record

The adapter currently handles native HTML text and approved display attributes, direct DOM text assignments, supported HTML fragments in direct DOM assignments, and selected scene narration, dialogue and choice labels. Scene substitutions are passed to the original parsers as neutral markers and expanded at the end of `replaceCodenames`. Commands, choice destinations and dynamic substitutions remain in their original positions. Each emitted file is reparsed, checked against every recorded protected span it contains, and reversed to the original source bytes. The overlay verifier rebuilds the expected files and compares their exact contents and path set.

| Input | Patchable catalog entries | Extracted display occurrences outside the adapter | Unresolved extraction rows |
| --- | ---: | ---: | ---: |
| Desktop v14 archive source snapshot | 25,794 | 785 | 34,632 |
| Web v14 source snapshot | 25,806 | 787 | 34,595 |

Both inventories record 5,122 protected occurrences for the reviewed writer handlers, Duelist DOM arguments and controller filters, and Honeycomb identifiers. `writeFunction` uses its first argument as the click handler and displays its second through `replaceCodenames`. The `DL.ui.el` receiver and its aliases put the first two arguments into `createElement` and `className`, with the fourth going to `textContent`. In Honeycomb, the original effect operands drive target and status resolution, card and enemy lookup, tag predicates, layout, and saved-card migration. Labels shown for those values use their renderer bindings.

The inventories also protect 3,022 occurrences per edition in the canonical prompt and card-rule vocabularies. The fourteen image-prompt tables supply normalization, filtering and generated prompts through the WebUI. The Duelist fixer supplies canonical English to the rule compiler. The first argument of `RegExp` supplies a pattern. This review leaves the patchable catalog entries and the source fingerprints identical in both editions.

Each edition adds 182 bindings for literal scene-writer labels, reviewed Honeycomb markup builders, and direct Free Duel menu labels. The game displays the translated writer labels after processing the original choice and scene behavior. HTML bindings change only complete visible text or approved attributes. The shared fixture selected 954 text entries and produced 47 verified modified files per edition. The full originals produced zero modified files, including all 44 registered desktop images.

The 954-entry overlay passed the same loopback HTTP playthrough on both editions. A translated train choice reached the translated scene and carried the entered name into dialogue. Saving slot 2 in the morning, advancing to evening, and loading slot 2 returned to Day 2 Morning. Continue reached the house. In Honeycomb, `Удар мечом` showed `Проверочный урон: 6.` before and after leaving the run and reloading. The web source capture used matching media from the full v14 archive for this run.

Scene markers survive the stock uWu letter replacements and expand in the final display step. Both local games retained the translated `QA Submit` label when the Mayor's Office enabled uWu, and the same button disabled it again through the stock handler. The generated `OwO`-style suffixes still appeared while the option was active. In the desktop Honeycomb deck, the localized Damage label also filtered on the original `damage` key, and the card retained its calculated damage of 6.

The extractor now leaves uWu spelling fragments within the editable prose in 933 existing catalog entries. The form renderer exposes the visible label inside a markup argument while keeping its input ID, type and default value. Keyword and mechanic names have 28 additional tooltip aliases. The card engine still matches the original keyword grammar.

Both editions verified the 1,016-entry pack and their full-catalog no-op packs. Desktop verification also covered four test image replacements and all 48 original textures in a no-op. In the actual game, `Ваше имя` and `Как вы выглядите?` appeared before character creation, and the original text field accepted the entered name. Save, time advance, load and Continue returned to Day 2 Morning and the house. Both Honeycomb runs restored `Удар мечом` with damage 6 after a browser reload.

The next pack adds 20 collection and tooltip entries, including the Thirst orb labels, exposure ranks and the Summon tooltip's `{count}`. The collection uses its original headings as group keys and formats the displayed headings separately. Both editions displayed `QA commons · QA Default` and `QA commons · QA Neutral` in Compendium with the original card groups. A new run on each edition reopened the same localized card with damage 6 after reloading. Both 1,036-entry overlays verified byte for byte. Full-catalog no-op packs emitted zero game files, including all 48 unchanged desktop textures. An isolated renderer probe used the stock Summon and Thirst definitions and verified the displayed limit with values 5 and 8, the original Thirst predicate, and the stock fallbacks for an unknown orb and a replacement description.

The Russian text preparation resolved 158 nested markup occurrences per edition to existing inventory entries. The digging reward renderer uses the same description alias after checking the original caption. Eleven new Mod Hub entries cover author and version labels, remove buttons and disabled statuses. The original mod metadata, identifiers, and handlers supply the dynamic values. Static verification matched every previous catalog entry exactly and parsed the modified reward renderer with its original condition and fallback. [Russian localization checkpoint](docs/ru-localization.md)

The Diggy panel adds nine editable labels and accessibility descriptions. Three new scene entries cover timed, stamina and cleared exits. The markers leave the original conditions, speaker commands and line breaks in place. Browser notices for missing mods, cleared mod data, storage errors and draft recovery map their extracted fragments to existing message IDs. Each edition resolved 37 existing inventory rows and retained every earlier catalog entry in full.

The town day display reads a localized date format and labels for Morning, Evening and Night. Save and Load expose the Load and Delete actions and format the stored scene counts at display time. The Diggy crystal timer accepts a complete message with its original seconds value. Unit fixtures checked unchanged progression keys, unchanged stored save data, and fallback for custom time labels and save metadata. Both editions kept every existing catalog entry and protected source row.

The next source pass verified 330 previously unresolved markup fragments per edition as tag and attribute syntax. It also traced 89 authored strings bound to scene interpreters and recovered 938 dialogue and narration entries across the mayor, carpenter, shopkeeper and Diggy sources. The original game file fingerprints and all existing editable entries match. The `Back to digging` alias has one additional confirmed occurrence. Static marker reinsertion checked every new scene entry against the protected spans and parsed all four emitted scripts on both editions.

The Logbook extractor links 62 mixed fragments to existing title and body entries. Forty-six link to both fields. Diggy's 47 junk templates add 50 dialogue entries and three size captions. The captions use the same localized names as the haul summary and preserve the original `treasure:` keys. Static reinsertion parsed both affected scripts in each edition and verified the 47 original headings and their surrounding protected data.

The mod editor adds 115 field labels, fixed captions and dropdown option names. The dropdown renderer still sends stock values to storage. Static reinsertion verified every schema key, default, stored value, display condition and action in both editions. The inventories protect 316 occurrences in three older Diggy tables that the adjacent live Diggy script replaces before gameplay.

The mayor's diagnostic input adds 45 display messages. The adapter supplies the translated copy at `writeSpecial` after the original branch selects and records its result. It keeps the 29 command keys, all 46 original assignments, the subscriber check and the rename dispatch value. Each of the 21 codes printed in the help matches a stock branch after the original input normalization.

The speaker pass binds 16 default captions at 54 source occurrences, eight Rooby names and titles, and 76 Egg dialogue lines. Captions are localized after portrait resolution. Rooby dialogue names and stage titles use separate glossary contexts and keep the restoration arrays intact. Egg uses the original random selection and retains the four line breaks in the multiline entry. The explicit scene-speaker audit links 11,748 extracted dialogue rows per edition to 49 canonical glossary records.

The HTML coverage pass accounts for 1,754 earlier review rows per edition. It verifies 1,261 structural fragments and links 228 mixed fragments to their existing captions, including the title launcher and character creation. Another 72 fragments share 27 existing Honeycomb event entries. The mod editor adds 102 tooltip entries across its help table, schema and inline `dataset.tooltip` assignments, with 68 protected line breaks and command examples.

The animated title uses a single glossary-linked heading for its two rows. A localized heading creates display positions and sizes from the corresponding stock orientation layout. Both original layouts, title art paths, animation handlers and the clickable version entry remain available to the existing renderer. A static fixture checked the portrait and landscape paths and the original changelog action.

The 17 stock first names use their approved glossary records in the town dialogue, Logbook, gallery and embedded Duelist cast. The display lookup checks the character ID and the exact stored name. A different name from a save remains the displayed name, and the original names and rename fields stay in the save format. The gallery caption uses the same display name and exposes a single reorderable argument.

The character creator exposes both counters in the excluded-character caption. The save export exposes the download link label and retains the original filename and payload. The localized title applies glyph sizing after its existing HTML loop so its changes can be combined with protected title markup.

An initial desktop static probe exercised native HTML, generated HTML text and attributes, JavaScript text assignment, a scene with original markup, a choice label, and calendar narration. The synthetic strings included Latin with combining marks, Cyrillic, Greek, Arabic, Hebrew, Devanagari, Thai, Han, Kana and Hangul. The probe verified text reinsertion and HTML/JavaScript escaping. A later probe on both editions preserved Day 7's three starter keys, reordered three combat-log format placeholders, rejected a missing placeholder before creating output, and verified byte-identical overlay reconstruction and zero changes for no-op packs. The renderer audit documents macOS font fallback, the measured card text boxes, and in-game samples of Arabic bidi, Devanagari shaping and Chinese wrapping. [Renderer audit](docs/renderer-feasibility.md)

The inventory still includes unresolved extraction rows and display occurrences outside the current adapter. They include partly understood choice keys, card and inventory fields, and lettering candidates beyond the reviewed artwork. Duelist compiles the original English rules and uses separate display bindings. The patchable catalog count measures the static adapter surface. A complete game translation requires source classification and editorial review of the remaining occurrences.
