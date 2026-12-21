# Source-only recovery for 0.3.3

The canonical editable checkout is `main` in `Master1C8/syrup-town-translator`.
The archival build used `95b2e34650092cc327c64eeada9be6ce72219d55`. GitHub independently restored all 55 paths at this revision, including file modes and Git blob hashes.

## Restore the delivered packages

The [maintainer-only recovery draft](https://github.com/Master1C8/syrup-town-translator/releases/tag/untagged-6bf18f0729a09e455aaa) contains the exact delivered bytes.
Authenticate to GitHub as a maintainer, then download the required assets into a scratch directory.

```sh
gh release download source-recovery-0.3.3-95b2e34 --repo Master1C8/syrup-town-translator --dir restored-release
shasum -a 256 restored-release/*
```

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `Syrup-Town-Translator-0.3.3-macOS-arm64.zip` | 48792251 | `1db482752dd93971fd94de57ba4a57a4896cac3002e7fa2165eb2143ec1c9fea` |
| `Syrup-Town-Translator-0.3.3-Windows-x64-Setup.zip` | 44977176 | `224c2d77007086631b2e0b0c63768740e60f07a174724cbe25f85925e85449aa` |

All listed assets were downloaded from the draft and independently verified by size, SHA-256, and archive integrity.

## Rebuild

Use the [documented build steps](docs/RECOVERY.md) with the current editable checkout.
The documented clean macOS arm64 build passed with CPython 3.12.15 and Node.js 22.23.3. On Windows, the verified current x64 freeze was recovered from the delivered installer. All 1,068 launcher files matched the release staging input, including 12 project modules and resources checked against Git source. NSIS 3.13 rebuilt the installer byte-for-byte from the restored payload. A fresh guest-side freeze has not been confirmed.
Existing runtime and visual acceptance remains tied to the delivered artifacts and their recorded environments.
