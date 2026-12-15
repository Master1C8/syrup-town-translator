# Syrup Town v14 desktop artwork

The verified full WEBP archive contains 6,917 raster paths. SHA-256 groups them into 6,753 distinct files. The raster manifest records dimensions, color mode, frame count and actual format for each path, including six JPEGs, two PNGs and one ICO. All 6,917 paths passed Pillow's format check. Shard receipts bind the OCR results to the manifest and archive.

Apple Vision revision 3 in fast English mode returned candidates for 1,175 distinct files, covering 1,191 archive paths. The remaining 5,726 paths produced no candidates. This is a lettering search index. For example, the system UI scan missed the Logbook and No Fur lettering and misread the stylized Continue button. Candidate bounds use normalized coordinates measured from the bottom-left of the oriented raster. Identical bytes share candidate evidence, while each path retains its own runtime references and review disposition.

## Reviewed system UI

Two sheets covered the 32 paths under `images-webp/system/ui/`. The original RGBA artwork was composited onto a neutral review background. Asset labels were placed outside each tile. The 1240 × 852 sheets were reviewed through WebP previews at quality 80. Their preview SHA-256 values are `6a2b4f5df21ac50b0ce80273b09a59146cc73ee6e14441d5e09cd8a99576eae5` and `22bfc5dd90cffdd33f93bcbd7186d1d7fdea4d3721f071bc9b5de2fcfa0fad68`.

- The media registry now covers save, settings, inventory, logbook, trophy and scrapbook labels, the two title images and the three legacy controls. The scrapbook image has partially covered Logbook lettering. No Fur, Furry and the large Settings button are archive assets with no source consumer verified in this audit.
- Thirteen unlettered controls and decorative assets or legacy SV marks are explicitly preserved by path and source hash. The two audio-symbol controls retain their existing replacement bindings.
- The three title backgrounds were reviewed separately at full composition and in source-pixel crops. The title text is rendered independently over these backgrounds. `titleLandscape` and `titlePortrait` have painted mailbox panels and door fixtures. `titleEmpty` has a small painted mark on the mailbox flag with no reliably readable words. The audit preserves the three backgrounds. Other artwork directories still require review.

The 1280 × 568 WebP80 composition preview has SHA-256 `274c94c93e48c7f2786b5edf68321345a618d3baf135ba28ecd1887aeb7f8a28`. The 850 × 690 WebP80 detail preview has SHA-256 `f5ad5eaaf543d9228553b3011165e92fdafd2b635b1780fc36568ddf25b8a429`. Crop bounds are [left, top, width, height] in the original raster.

| Background | Source SHA-256 | Mailbox | Door | Runtime consumer |
| --- | --- | --- | --- | --- |
| `titleEmpty.webp` | `cc70a72141f51350e1d42da72fe2f0378b58d4fc03560751ddf920293e7a150f` | `[246, 670, 130, 130]` | `[553, 527, 107, 65]` | `title.js`, `index.js`, `scenewriting.js` |
| `titleLandscape.webp` | `fa025c8e81138c1f7fe849c1e8dbe64d65d737bb0485b2d771b37eb9d64685f1` | `[356, 1140, 250, 236]` | `[1190, 1020, 180, 134]` | `style.css` landscape background |
| `titlePortrait.webp` | `2384c21bc001366a9ed0b991095391cba180afbcd3c44b359df534b91eceb413` | `[0, 1820, 135, 290]` | `[702, 1380, 196, 156]` | `style.css` portrait background |

The delivered mechanism permits an opaque RGB WebP replacement for `titleFull.webp`. The registry requires matching mode, dimensions, frame count and metadata for each replacement. RGBA assets also require the original decoded alpha mask. All 16 source images round-tripped as an empty overlay, and a pack with 16 synthetic replacements and one text entry verified byte for byte. These pack checks exercise format and reinsertion. In-game display and typography remain unverified.

## Modding guide and animation instructions

The modding sheet covered all ten images under `images-webp/misc/modding/`. The targeted sheet showed the flowchart, the animation guide and a source-pixel crop of the vault backdrop. Their prepared preview hashes are `2b933a8369debfe7ab4cf2f04c384df1d0491d4adea54eaffcce90fe319b4798` and `b2b35a6b61ed22211aa509eb279ff10dcd9576b9bb8dd802e8237b666cbe5b0e`.

The captions for `modsIntro.webp` and `misc/animated.webp` are editable. Their protected rectangles are in original raster coordinates [left, top, width, height]. The first protects the embedded modding panels [0, 148, 1134, 469]. The second protects the Explorer window [37, 137, 643, 124], including `images-mp4`, `images-webp`, `scripts`, `sound` and `index.html`. Use lossless WebP so these rectangles decode to the exact original pixels. The builder compares their decoded pixel hashes before writing any output.

The `modGuide-1` flowchart is preserved as a reference for the sample scene IDs. The inpainting screenshot and red-circled logbook screenshot are preserved as technical references. The original and background-removed sprite examples contain no labels. The later OCR review below records the encounter and export captures and the alternate vault artwork.

A pack with all 18 image bindings and one text entry verified byte for byte. A full original-image pack changed zero files. A candidate with one changed RGB channel inside the protected Explorer window passed the format and geometry checks and failed at the pixel check. A pack targeting the preserved flowchart failed at target validation.

### Scene and event editor captions

`scripts/misc/modding.js` displays `modGuide-3` and `modGuide-4` in its scene and event writing tutorial. The replacement bindings cover the red explanatory captions. The underlying editor screenshot retains the original command examples, including `doeF`, `im doe/hot1`, `event doe1` and `finish`. Keep the command suffix `F` and the command `event` as written when translating the annotations that cite them. The source-path keys and runtime examples in the guide script remain canonical.

Each editable rectangle is [left, top, width, height] in original raster pixels. The validator clears those rectangles to zero in a decoded copy and compares the resulting pixel hash with the registry. Save as lossless WebP to preserve the rest of the screenshot. The 1280-pixel WebP review previews have SHA-256 `58d67e3a0c18fb07f04f41af5dde4e95aa6fe721ca5eebd4164345f85cb3bb7b` for the scene editor and `314c70799384518e604f50ceddf69ae39b814dbd94412a4cee91a8d90bcab8bb` for the event editor. Source hashes are in the registry.

The combined desktop probe exercised the full set of 20 bindings. The two editor fixtures each changed a single RGB channel at a caption pixel. A second fixture per editor changed a single channel in the surrounding screenshot. Both positive fixtures passed and both outside edits failed before overlay creation. The prior registry fingerprint was rejected and full no-op verification emitted zero files. Localized caption readability and in-game presentation remain unverified.

## Release-note artwork

The v14 poster appears through `writeChangelog('v14')` in both the mailbox release and title-screen history. Its editable rectangles cover the `Syrup Town` lettering on the sign. The `v14` badge, playing-card numbers and art outside the rectangles retain their exact decoded pixels. The mod-support letter displays `changelog/believe` in the `censorship` scene. Its caption `Believe in the Noodle!` has an editable rectangle. The source file and exact image path remain unchanged in each stock consumer.

The prepared WebP preview hashes are `a169f4debd9afe8a8477eff3db1bd34abbe816a27d614a164950450b94145885` for v14 at 1280 × 864 and `2fde82b294fe8cbdf5cfcf877c3f06b68d6f4411f18ff783ce1a57cbd04ec1f9` for the mod-support letter at 832 × 832. The registry pins the original source hashes and edit bounds in raster coordinates.

The RGBA poster needs lossless encoding that preserves transparent RGB. With Pillow, `lossless=True, exact=True` retained every channel outside a one-pixel edit. The default lossless encoding kept alpha identical but changed RGB at transparent pixels, and the builder rejected it. The same pixel checks rejected a changed channel in the version badge and a changed channel outside the mod-support caption.

### Older release posters

The `v12` and `v13.1` branches in `scripts/gameplay/scenewriting.js` request their own image paths. The v12 binding covers the title lettering, and the v13.1 binding covers the title and the word `Demo`. The version badges, plus mark and other pixels outside the registered rectangles retain their original values. The v13 and v13.1 assets have identical source bytes. The v13 branch displays text with no image, so the archive's separate `changelog/v13.webp` path is protected as unused release artwork.

The full-frame WebP80 review copies have SHA-256 `cb462f7ee063a11bab3ebc329ee61a8bfba8c7b420af912e38c4e7f4acbed2d3` for v12 at 1280 × 960 and `57e7588b002ca17c66afe08adc3193268a0faadd7c5c0e0417ffdebc89b4ec23` for v13.1 at 1280 × 731. The registry records the original SHA-256 values and editable bounds in original raster coordinates.

The build verified 24 synthetic texture replacements with 8,320 synthetic text entries. Positive fixtures changed one RGB channel inside each new rectangle. Separate fixtures altered a pixel in each version badge and in the plus mark. The builder rejected those three edits, a pack targeting the protected duplicate, and a stale media registry fingerprint before writing output. A pack using every original texture and all original text emitted zero files. These checks cover reinsertion and pixel protection. In-game display of the localized posters remains unverified.

Two later sheets covered all 18 assets in `images-webp/changelog/`. The 13 additional release posters have editable title rectangles, with the `Shortstack Version` ribbon included on v1.5. The original version badges and peripheral artwork remain outside the editable rectangles. The history in `scripts/menus/windows.js` displays the eight v1 through v6 posters, including v1.5 and v2.5. `writeChangelog` displays the five v7 through v11 posters. The 1240 × 852 WebP80 review copies have SHA-256 `b3554fd2dceb4443bc7ef8f21f7e81d9a78a2b9abd29cf7ba1d936acabbb9e0a` and `40146d25b031fdb73236a20b09e0d8a717e4b3270f91954e525fb487137b1f17`. The registry records original raster coordinates, source hashes, and the pixel hash outside each editable region.

All 13 one-channel edits inside the new rectangles built and verified byte for byte. The corresponding v2.5 edit outside its rectangle failed at the protected-pixel check before output. A pack with all 44 original images and the full text catalog verified as zero changed files.

## Combat controls and style cards

The full desktop and upright-phone shelf ends contain the same painted End Turn label. The shared editable rectangle is [189, 305, 253, 76] in each source's 512×512 canvas. Their inactive counterparts have blank plaques and retain their original hashes. The prepared review copy has SHA-256 `fa6b16e011199ab13622248930eeb725b154046fa5d920bdb70ffd2089246619` at 1136×1093.

The five Settings style cards contain titles or descriptions baked into RGB JPEGs. Each binding preserves the original dimensions, format and metadata. The review sheet has SHA-256 `8be1001449bc43e3b99a49f21fa8ee5323f5e76471b64d4182442abdb6376575` at 1280×1161. The local desktop Settings screen loaded all five images, including a test JPEG with changed file bytes and the original appearance.

An End Turn fixture that retained the original EXIF and ICC accepted a one-channel change inside the editable rectangle. The corresponding change outside the rectangle and a PNG substituted for the JPEG were rejected before output. A no-op pack with all 31 original textures emitted zero files.

## Collectible lettering and encounter guide

The inventory and collection room display the Mesu and Mommy magazine covers and the front of the collectible coin. Their visible `Syrup Town` and `Syrup` lettering now has editable rectangles. Small unconfirmed marks at the foot of the Mesu cover remain outside those rectangles. The encounter guide `modGuide-2` has four rectangles for the three red captions. The underlying editor fields, example requirement, and arrows retain their original pixels.

The archive's three `backdrop-vault-*` candidates carry diegetic map labels. The pinned region tables request the distinct `map/background-vault` artwork. `overview5` is a placeholder chapter in the pinned encounter script. The `collectPog` trophy path occurs in a commented-out definition. These five paths are preserved as unused artwork. The Master Index screenshot, `modsSprites-4` and `modGuide-5` are preserved as interface references.

The targeted OCR sheet covered 12 assets, with source hashes and crop bounds recorded per tile. The 1240 × 825 WebP80 preview has SHA-256 `195d885c4f739f14167c6203a14275ee37c4156f62563f8469af38cfe43e903b`. The 1024 × 474 preview for the encounter annotations is cropped at [148, 237, 1024, 474] in the original image with SHA-256 `466bd51fc8f9457105580b6d3373d1a7dfde9597b29cefdd9cd8d52107e9a508`. Its WebP80 SHA-256 is `f71e6c35773a428429f4116b66118e3c6de15022561c6ccf159a7763cd597731`.

The 980-entry desktop overlay verified with four one-channel edits inside the new rectangles. The alternate vault asset was rejected as a preserved target. Changing an editor pixel outside the guide captions failed at the protected-pixel check. All 48 original images and the full text catalog yielded zero changed files. These checks exercise byte verification and mask preservation. Localized lettering needs a visual check once language artwork is available.

## Reproduce the scan

Use the pinned desktop source snapshot and archive, Python with Pillow, a RAR5-capable `tar`, and macOS with Swift and Vision. Use a fresh directory.

```sh
set -e
audit=extracted/desktop-raster-review
mkdir "$audit"
node tools/download.mjs verify
node -e 'for (const file of require("./inputs/desktop-v14/archive-inventory.json").files) if (file.family === "image") console.log("Syrup Town/" + file.path)' > "$audit/paths.txt"
tar --no-same-owner --no-same-permissions -xf 'inputs/Syrup Town v14 WEBP.rar' -C "$audit" -T "$audit/paths.txt"
python3 -B tools/audit-raster-artwork.py inputs/desktop-v14/archive-inventory.json "$audit/Syrup Town" "$audit/raster-manifest.json"
swiftc -O tools/scan-raster-lettering.swift -o "$audit/scan-raster-lettering"
for shard in 0 1 2 3; do
  "$audit/scan-raster-lettering" "$audit/raster-manifest.json" "$audit/Syrup Town" "shard:$shard/4" > "$audit/ocr-shard-$shard.jsonl"
done
node tools/verify-artwork-scan.mjs "$audit/raster-manifest.json" "$audit/ocr-summary.json" "$audit"/ocr-shard-*.jsonl
```

The raster manifest from Pillow 11.3.0 had SHA-256 `7ce75b1b9b1510f50556148f6855a70349d80ede85e2d27bacb60ece9dac3563`. The OCR summary from macOS 27.2.1 build 26B131 had SHA-256 `7043dd1428fc5e200d08b0de19e64f00b9238d69acdf177745ee6837fe9e3204`. The verifier rejects incomplete, repeated or stale shards and retains each candidate's original archive paths.

To reproduce the first UI contact sheet:

```sh
python3 -B tools/make-artwork-contact-sheet.py "$audit/raster-manifest.json" "$audit/Syrup Town" images-webp/system/ui/ 1 "$audit/ui-review-1"
python3 -B ~/.codex/tools/screenshot_preview.py "$audit/ui-review-1/contact-sheet.png" --output "$audit/ui-review-1/contact-sheet.webp"
```

The sheet's JSON records each original path, SHA-256 and tile bounds. Use page 2 for the remaining UI files. When the reduced sheet leaves lettering ambiguous, inspect a source-pixel crop before classifying it. Generated sheets, OCR results and replacement probes are local working files under `extracted/`.
