# Syrup Town v14 Russian text localization

The current stage is `source`. The approved mode is standard localization from English to Russian (`ru`) for the pinned desktop and web editions. The deliverable is reviewed locale data in the canonical checkout. The owner selected a text-only scope with original images. Game, installer and runtime checks are outside the CLI translation stage.

## Inputs and coverage

- `./vnrevival glossary work syrup-town ru` confirmed 184 source and 184 Russian entries in the same order, with zero missing, extra or empty rows. The parsed Russian layer matches SiteForMods commit `d325ae74`. Its compact JSON SHA-256 is `156a91be28e43c9a04646992336d729615f2c196e3c89ec9a796e4deae4046f7`. The protected English glossary file SHA-256 is `e6a321c52b1d851cf555642d831974fe389d8b9fa155fcb54d37f8b625e223b0`. Apply the recorded Russian naming and neutrality decisions from `data/games/syrup-town/glossary-review.md` and `glossary-sources.md` in SiteForMods.
- The current `*-speaker-scenes-catalog.json`, `*-speaker-scenes-inventory.json` and `*-junk-source/` exports are in `extracted/v14-ru-source-preflight/`. The desktop catalog fingerprint is `048d012603bd96223b23b4f820f7ce72258c0677719037ca048f8dbae4ddaa3a`. The web catalog fingerprint is `dcf87fd3273559fa2d432b1394433edaae5773c0b1cbccf9277331ba5771b4e9`. The source export manifests and original game file hashes are identical to the previous packet.
- The editions share 25,671 exact entry IDs and translation pieces. The web edition adds twelve IDs. The catalog still reports 1,115 desktop and 1,117 web extracted display candidates without a binding, plus 36,121 desktop and 36,084 web unresolved extraction rows. Those counts include technical fragments and cannot establish translation coverage.
- The extracted special-scene inventories track six families and their evidence. Each has open source or locale decisions. The title family includes both generated text and preserved artwork. Review the generated text within the current scope.
- `gpt-6.2-sol` with `xhigh` was verified in the active session metadata. The existing Russian QA overlay uses test wording. It is excluded from the authored locale.

## Shared process binding

The stages follow the SiteForMods shared `ROUTING.md` (`75fac761503c8cfdeee6281629fa158ce6661f8acaf02e225cee4a66861aa093`) and `CHECKPOINT.md` (`fdb88111908321723457532f3e282ac71af8748723db955d6fd21cc3c6ea4712`). The installed universal prompt SHA-256 is `d32a7f54b3a0634fb31b1c510249eb219e101076cd41cef140636b435e3bae4e`. The audit protocol SHA-256 is `3fa62673e36744beab611c70ae3720ccbfc15ce39e7443db7cd97dbfeaa9a129`.

| Stage | Current result |
| --- | --- |
| `scope` | `ru`, standard, v14 desktop and web, local text-only delivery. |
| `probe` | Prior synthetic Cyrillic renderer and loopback tests cover the verified paths. [Evidence](renderer-feasibility.md) |
| `source` | `npm run localize -- catalog` and `inventory` regenerated both reports. The original manifests match. The complete visible-text and special-scene inventories still need source classification. |
| `glossary` | Structure and hash parity verified with the canonical workflow. Explicit extracted dialogue prefixes are linked to the approved glossary. Implicit and generated speaker paths still require review. |
| `translate-edit` | No authored game-text batches yet. Complete the source and glossary gates and the Russian decisions for in-scope special scenes first. |
| `editorial` | Pending full semantic coverage and an independent closure review under the universal protocol. |
| `resources` | Original artwork preserved by scope. Check the corpus against verified Cyrillic renderer and font roles once authored. |
| `package` | Pending authored locale and static validation. |
| `runtime` | Unrun for the Russian locale. The earlier test overlay has separate evidence. |
| `screenshot-upload`, `screenshot-review` | Outside the current text-only task. |
| `delivery` | Pending reviewed Russian text data and canonical integration. |

## Resume point

The first packet reconciled 158 nested inventory markup rows per edition, attached 11 Mod Hub labels, and connected the digging reward caption to its shared inventory description. The next packet added nine Diggy panel labels and three retire scenes and resolved 37 extraction rows per edition. Twenty-four of those rows map to existing browser notice IDs. Static checks preserved the timed and stamina branch selector, the player commands, the line breaks, and the locked inventory spans. Every previous catalog entry compared exactly and all 124 repository tests passed.

The HUD and save packet added eight entries per edition and resolved seven extraction rows. It covers the day and period display, the Load and Delete actions, the scene counts in older and new saves, and the Diggy crystal countdown. The fixture kept stock time keys and stored scene counts exactly and exercised a custom time and custom date. Both inventories retain every previously protected row.

The next source packet verified 330 extracted fragments per edition as generated tag or attribute syntax and reclassified 89 authored scene strings. The new extractor recovers 938 scene entries in the mayor, carpenter, shopkeeper, and Diggy code. Static reinsertion generated markers for all 938 without overlaps with protected spans and parsed the four resulting scripts in both editions. Every prior entry keeps its editable pieces and operands. The existing `Back to digging` label gained an occurrence in Diggy and keeps its stable ID and target. Both inventories retain every protected row from the previous packet.

The Logbook and Diggy junk packet resolves 62 Logbook rows per edition against the exact parser segments. Forty-six rows span both the title and the body. The active `diggingJunkArray` adds 50 dialogue entries and three size captions for 47 junk records. The legacy scene caption and current haul share the canonical inventory alias while the parser and item grants keep their stock keys. Static reinsertion generated 75 dialogue markers per edition, parsed both affected scripts, and matched every checked protected span. Every previous catalog entry and protected inventory row remains. All 127 repository tests passed.

The mod editor packet adds 115 direct display entries and retains all prior entries. It covers field names, fixed action captions and option labels where `createInputFromType` uses a separate stored value. Static reinsertion parsed both scripts and verified the schema's original keys, values, defaults, conditions and actions. Both entry pages load `test.js` and `diggy.js` in that order as consecutive classic scripts. The second script replaces `digTreasureArray`, `diggingJunkArray` and `quickerClothesAdderArray` before the first gameplay consumer. The two immediate calls in `test.js` preload tile images and register grotto locations. This resolves 316 stock rows from the superseded declarations per edition, including 73 extracted display fragments. The full asset inventory is identical. All 128 repository tests passed.

The diagnostic input packet adds 45 message occurrences. The scoped display copy preserves all 46 original assignments to `message`, the English subscriber match and the `renamingRoom` dispatch. Three messages expose a single `{value}` for the original input echo or supporter name. The names `mayorF`, `shopkeepF` and `carpenterF` still reach the stock renderer. Both editions retain the 29 command keys and all prior catalog entries and asset rows. All 21 displayed help codes match their corresponding stock keys after the original normalization. The hidden `rosebud` call in the mayor's script has no corresponding case in this version and remains on the original fallback path. Static reinsertion verified 679 protected spans per edition and all 129 repository tests passed. Russian wording for the case remains pending the glossary and source gates.

The speaker and character effects packet adds 16 fallback captions with linked glossary IDs at 54 occurrences and eight Rooby names and stage titles. The name overrides are display-only and preserve the hidden `???`, mutable names, identities, portrait lookups and external restoration arrays. The 76 Egg lines retain their order and random selection. The single multiline line keeps all four `<br>` tags. Both editions retain all earlier entries and asset rows. Static reinsertion parsed three affected scripts and matched 3,946 protected spans per edition. All 130 repository tests passed.

`node tools/scene-speaker-audit.mjs <game-root> <source-export> <glossary.json> <report.json>` mapped all 11,748 explicit extracted dialogue occurrences per edition to 49 canonical glossary records. The occurrence lists match exactly across the two editions. The `*-scene-speakers.json` report fingerprints are `51f0c43a47c07dab21e336f24c993fa2fb0b2615f0ac8b14c878e8f0697173eb` for desktop and `e0726eb871ed85655ca6233bef3495838e250eadad244041d6fe76deeb18c88a` for web. This selector covers the source prefixes, including the four spirits as speakers, the twin aliases, and the calendar's grouped speakers. Review implicit or generated attributions and any speakers in currently unbound scene text before closing the glossary stage.

Continue source classification with the unmet special-scene cases and the tooltip and help fields in `scripts/misc/modding.js`. Preserve literal command examples by their exact spans.

Resume in a fresh or compacted context under the shared execution contract. This checkpoint preserves the verified source packets and the exact continuation point.
