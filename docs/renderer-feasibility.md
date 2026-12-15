# Syrup Town v14 renderer evidence

Historical evidence for the retired static overlay at revision `05a6374`. The overlay commands below describe that revision.

The bundled-font audit used the verified desktop source snapshot and Fontconfig 2.18.3 `fc-query --format='%{charset}'`. A passing sample means every listed scalar has a cmap entry. Browser rendering and in-game layout remain unverified.

| Group | Sample | Stock faces covering the whole sample |
| --- | --- | --- |
| Latin | Aéñ | Handmade, Marker, Playtime, Railway, Simple Summer, Spooky |
| Extended Latin | Așőğđčł | None |
| Vietnamese | Aắệễư | None |
| Cyrillic | Жїљ | None |
| Greek | ΆΩς | None |
| Arabic | عَرَبِيّ | None |
| Persian | پژگ | None |
| Hebrew | שָׁלוֹם | None |
| Devanagari | क्षि with ZWJ after the virama | None, excluding the format control from the cmap query |
| Thai | กำลัง | None |
| Simplified Han | 汉龙 | None |
| Traditional Han | 漢龍 | None |
| Japanese | 漢かなカ | None |
| Korean | 한글 | None |

The main site's canonical locale catalog determines the target languages. Extended Latin is relevant to several locales, and the Vietnamese, Greek, Cyrillic, right-to-left, Indic, Thai and East Asian samples expose distinct font or shaping dependencies. This table uses probe samples. Final per-locale coverage must use all scalars from the authored text and the real fallback faces.

| Render path | Source evidence | Implication for runtime verification |
| --- | --- | --- |
| Main menus and scene dialogue | `scripts/css/style.css` declares `--font-title`, `--font-hand`, `--font-body` and `--font-display`. Several routes use only the bundled face or platform fallbacks. | Confirm actual chosen faces, punctuation ordering, dynamic names and wrapping in desktop and narrow layouts. |
| Honeycomb card measurements | `honeycomb-font-metrics.js` embeds advances for Norwester and Railway; the corresponding CSS families include platform fallbacks. | Measure localized labels and body text against the face actually displayed. The stock table does not establish widths for new fallback glyphs. |
| Duelist HTML and Canvas card faces | Stock `ui/faces.js` splits tracked text with `charAt(i)`. A pack with a changed card label patches the Canvas painter to measure and draw whole runs. Its browser direction probe uses the label itself, and the placeholder wrapper uses `Intl.Segmenter` when available. The paired HTML card label uses automatic direction and permits emergency wrapping. | Compare Canvas and HTML with equivalent RTL, combining, supplementary, Thai and CJK samples and the same card scale and layout. Test a browser with and without native Canvas spacing and `Intl.Segmenter`. |

Synthetic overlays for both editions were verified from exact source snapshots. Mock Canvas tests confirm the whole-run calls, tracking fallback, temporary state restoration, and boundaries used by the wrapping implementation. These tests supply no browser text metrics or screenshots. No game, engine, or installer was invoked for this audit. In-game progression and visual acceptance are pending.

## Native fallback and shaping probe

The [probe samples](renderer-probe-samples.json) cover all 30 target locales. The script compares their codes with the SiteForMods canonical catalog, excluding official English. It loads the verified bundled faces into CoreText by exact PostScript name, then reports font-file fingerprints, actual fallback runs, glyph IDs and positions, UTF-16 cluster indices, bidi run direction and wrapped line widths. The run used macOS 27.2.1 build 26B131 on arm64.

```sh
swift tools/probe-native-fonts.swift \
  'inputs/desktop-v14/Syrup Town/scripts/fonts' \
  docs/renderer-probe-samples.json \
  /Users/antonkrutov/Desktop/SiteForMods/lib/language-data/site-locales.ts \
  > extracted/coretext-renderer-probe.json
```

The 150 samples across five font roles produced zero missing glyph IDs or last-resort faces and zero line breaks inside Swift graphemes at the probe widths. Arabic, Persian and Hebrew produced right-to-left script runs alongside left-to-right runs containing Latin text and digits. Simplified and Traditional Chinese selected distinct PingFang faces. Japanese used Hiragino Sans, Korean used Apple SD Gothic Neo, Thai used Thonburi, and Devanagari used Kohinoor Devanagari. The report binds all eight system fallback files and the four bundled faces it observed. Its SHA-256 on this workstation was `75bf57a0de4620595cf34e6616cbb8dd22cd9ba59b9b54c248ecd9deb95d481f`. No system font files are included in an overlay.

| Role | Probe size and width | Maximum lines in the probe |
| --- | --- | ---: |
| Dialogue, Railway | 18 pt, 280 pt | 2 |
| Narration, Handmade | 18 pt, 280 pt | 2 |
| Menu heading, Playtime | 22 pt, 220 pt | 3 |
| Card heading, Norwester | 13 pt, 100 pt | 4 |
| Card body, Railway | 12 pt, 130 pt | 3 |

These are stress samples including mixed text, digits and punctuation. The widths constrain the native probe and leave the browser's actual box sizes and clipping unverified. For the untracked card-body sample, the stock Honeycomb width table estimates 335.8 pt for Arabic, 433.4 pt for Hindi and 551.8 pt for Thai. CoreText measures 171.1, 212.3 and 291.9 pt respectively at the same nominal size. The heading table estimates 244.8 pt for Simplified Chinese, while CoreText measures 286.5 pt. The stock table uses a constant advance for missing glyphs and its rules wrapper uses spaces. These comparisons identify both overestimation and underestimation, with real browser layout still needed to validate the impact.

### Honeycomb translated card names and rules

After a localized rules body is inserted into a mounted card, the fitter checks its actual DOM dimensions and selects the largest fitting scale within the game's configured range. It measures the whole styled body, including native line breaks, fallback glyphs, keyword spans and live numbers. It permits emergency wrapping inside long words and marks genuine overflow at the minimum with `data-vnr-card-overflow`. Font loading and card size changes trigger remeasurement. The observers live on Honeycomb's scene and overlay roots and disconnect on unmount.

Card headings use the mounted card's single-line size range first. If the heading cannot fit on one line, it uses the game's configured wrapped size and reports any remaining overflow. The fitter receives heading limits in a card attribute only when a display alias was selected. The `pileCardCount` route in `honeycomb-effects.js` compares the canonical `card.name` with `nameContains`. The six matching card names retain `Flurry` in their display aliases.

Simulated boxes exercise the one-line and wrapped heading paths, rules scale selection, horizontal and vertical overflow, font remeasurement, resize and teardown. Real card-face readability, clipping at minimum scale, and the accuracy of the separate headless warning estimates still require acceptance checks.

## Overlay locale behavior

When a text pack changes source files, the overlay declares the pack language on the HTML document. Selected narration, dialogue, choices and Honeycomb card text use first-strong bidi handling without changing the navigation layout direction. Narrative blocks gain emergency wrapping. Duelist Canvas measurement and paint both use locale-aware uppercase when the card style requests uppercase, matching the document's language setting. Turkish casing has a static regression for dotted İ.

Generate the six-surface sample packs from either edition's current catalog. They cover a Honeycomb title button, a story narration, a Honeycomb card name and rules line, and a Duelist card name and rules line.

```sh
node tools/make-renderer-probe-packs.mjs extracted/desktop-catalog.json extracted/renderer-packs
npm run localize -- build 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop extracted/renderer-packs/tr.json extracted/renderer-tr
npm run localize -- verify 'inputs/desktop-v14/Syrup Town' extracted/v14-desktop extracted/renderer-packs/tr.json extracted/renderer-tr
```

All 30 sample packs built and verified byte for byte on both editions. The read-back also checked the six payloads, locale declaration, both Canvas case conversions, and file hashes against the receipt. Full-catalog no-op packs emitted zero changed game files, and an image-only pack added only the replacement image. These static checks leave real browser shaping, narrow-screen wrapping, Honeycomb card fitting, progression and visual acceptance open.

### In-game script samples

Three five-entry synthetic packs ran in the desktop v14 game through loopback HTTP. Each localized the opening branch, train narration and a starter Honeycomb card. The tested decks showed the live amount 6 with each localized rules template.

- Arabic mixed-direction narration laid out Arabic right to left and the embedded Latin letters and digits left to right. The actual card ran with plaintext bidi and positioned its number and terminal punctuation to the left of the Arabic text.
- The first four code points of the Hindi narration shared the same rendered cluster bounds. The Hindi card name and rules fit their actual card boxes.
- Simplified Chinese narration produced three lines in a 575×690 viewport. The line rectangles fit the paragraph, and the Chinese card rules fit their clipping box at the same size.

These checks measured real DOM text and ranges. Native-pixel glyph inspection, the complete target-language matrix and other game surfaces remain to be verified.
