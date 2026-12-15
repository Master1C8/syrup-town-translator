# Syrup Town v14 Russian text localization

The current stage is `source`. The approved mode is standard localization from English to Russian (`ru`) for the pinned desktop and web editions. The deliverable is reviewed locale data in the canonical checkout. The owner selected a text-only scope with original images. Game, installer and runtime checks are outside the CLI translation stage.

## Inputs and coverage

- `./vnrevival glossary work syrup-town ru` confirmed 184 source and 184 Russian entries in the same order, with zero missing, extra or empty rows. The parsed Russian layer matches SiteForMods commit `d325ae74`. Its compact JSON SHA-256 is `156a91be28e43c9a04646992336d729615f2c196e3c89ec9a796e4deae4046f7`. The protected English glossary file SHA-256 is `e6a321c52b1d851cf555642d831974fe389d8b9fa155fcb54d37f8b625e223b0`. Apply the recorded Russian naming and neutrality decisions from `data/games/syrup-town/glossary-review.md` and `glossary-sources.md` in SiteForMods.
- The current `*-hud-save-catalog.json` and `*-hud-save-inventory.json` artifacts are in `extracted/v14-ru-source-preflight/`. The desktop catalog fingerprint is `8c985bc7cf49046da401f844170618c53f3e187430d82ccd050dfab5ea1eba4c`. The web catalog fingerprint is `ee3c55c65c988645d798b4a460ab959db844c26d582d47c4f4dae04b74eae9be`. Use the original source roots and verified exports in `extracted/v14-writer-markup-qa/` to regenerate them.
- The editions share 24,420 exact entry IDs and translation pieces. The web edition adds twelve IDs. The catalog still reports 1,997 desktop and 1,999 web extracted display candidates without a binding, plus other unresolved extraction rows. Those counts include technical fragments and cannot establish translation coverage.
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

Continue source classification from the generated markup fragments in `scripts/menus/windows.js` and the authored scenes in `scripts/characters/shopkeep.js`. Use the complete rendered template to prove which fragments serve DOM syntax, which already have an entry, and which still need a display binding. Resolve the affected speaker and special-scene dependencies before the first ordinary Russian packet.

Resume in a fresh or compacted context under the shared execution contract. This checkpoint preserves the verified source packets and the exact continuation point.
