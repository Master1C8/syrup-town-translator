# Syrup Town v14 Russian text localization

The current stage is `source`. The approved mode is standard localization from English to Russian (`ru`) for the pinned desktop and web editions. The deliverable is reviewed locale data in the canonical checkout. The owner selected a text-only scope with original images. Game, installer and runtime checks are outside the CLI translation stage.

## Inputs and coverage

- `./vnrevival glossary work syrup-town ru` confirmed 184 source and 184 Russian entries in the same order, with zero missing, extra or empty rows. The parsed Russian layer matches SiteForMods commit `d325ae74`. Its compact JSON SHA-256 is `156a91be28e43c9a04646992336d729615f2c196e3c89ec9a796e4deae4046f7`. The protected English glossary file SHA-256 is `e6a321c52b1d851cf555642d831974fe389d8b9fa155fcb54d37f8b625e223b0`. Apply the recorded Russian naming and neutrality decisions from `data/games/syrup-town/glossary-review.md` and `glossary-sources.md` in SiteForMods.
- The current `*-authored-catalog.json`, `*-authored-inventory.json` and `*-authored-source/` exports are in `extracted/v14-ru-source-preflight/`. The desktop catalog fingerprint is `7aa50cc34f503995cfb173a09bc64be6158bcd19adfc2d4c70c2727d875c268e`. The web catalog fingerprint is `2b5207127d76966e3a076b8495b9236477c63ed6c2f4e60709eb79f10fa309f8`. The source export manifests changed with the scene classification. All actual game file hashes match the previous exports.
- The editions share 25,358 exact entry IDs and translation pieces. The web edition adds twelve IDs. The catalog still reports 1,283 desktop and 1,285 web extracted display candidates without a binding, plus other unresolved extraction rows. Those counts include technical fragments and cannot establish translation coverage.
- The extracted special-scene inventories track six families and their evidence. Each has open source or locale decisions. The title family includes both generated text and preserved artwork. Review the generated text within the current scope.
- `gpt-6.2-sol` with `xhigh` was verified in the active session metadata. The existing Russian QA overlay uses test wording. It is excluded from the authored locale.

## Shared process binding

The stages follow the SiteForMods shared `ROUTING.md` (`75fac761503c8cfdeee6281629fa158ce6661f8acaf02e225cee4a66861aa093`) and `CHECKPOINT.md` (`fdb88111908321723457532f3e282ac71af8748723db955d6fd21cc3c6ea4712`). The installed universal prompt SHA-256 is `d32a7f54b3a0634fb31b1c510249eb219e101076cd41cef140636b435e3bae4e`. The audit protocol SHA-256 is `3fa62673e36744beab611c70ae3720ccbfc15ce39e7443db7cd97dbfeaa9a129`.

| Stage | Current result |
| --- | --- |
| `scope` | `ru`, standard, v14 desktop and web, local text-only delivery. |
| `probe` | Prior synthetic Cyrillic renderer and loopback tests cover the verified paths. [Evidence](renderer-feasibility.md) |
| `source` | `npm run localize -- catalog` and `inventory` regenerated both reports. The original manifests match. The complete visible-text and special-scene inventories still need source classification. |
| `glossary` | Structure and hash parity verified with the canonical workflow. Apply retained reviews to their pinned glossary content. Corpus-wide speaker and occurrence coverage is pending source classification. |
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

Continue source classification with `logbookArray`, whose scene-like fields feed the Logbook parser, and the remaining treasure labels around `diggingJunkArray`, which supplies both a scene and an item name. Trace the exact visible fields and their control consumers. Resolve the affected speaker and special-scene dependencies before the first ordinary Russian packet.

Resume in a fresh or compacted context under the shared execution contract. This checkpoint preserves the verified source packets and the exact continuation point.
