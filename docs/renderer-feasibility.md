# Syrup Town v14 renderer evidence

This is a static audit of the verified desktop source snapshot. The tests used the original seven bundled font files and Fontconfig 2.18.3 `fc-query --format='%{charset}'`. A passing sample means every listed scalar has a cmap entry. Browser fallback, shaping, glyph quality and layout remain unverified.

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
