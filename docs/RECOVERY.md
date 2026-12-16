# Syrup Town Translator recovery

The canonical editable source is [Master1C8/syrup-town-translator](https://github.com/Master1C8/syrup-town-translator). The public 0.3.0 installers were built from `c484e7f4dcddff34a42344cb6fc19fdec74df775` and published on the [Syrup Town page](https://vnrevival.fun/share/syrup-town).

## Restore the accepted installers

GitHub draft release `484383495` holds the exact ZIPs served by VN Revival. Repository maintainers can download them through the authenticated GitHub CLI. Run these commands in a recovery folder.

```sh
gh auth status --hostname github.com
gh api -H 'Accept: application/octet-stream' repos/Master1C8/syrup-town-translator/releases/assets/889139623 > Syrup-Town-Translator-0.3.0-macOS-arm64.zip
gh api -H 'Accept: application/octet-stream' repos/Master1C8/syrup-town-translator/releases/assets/889139620 > Syrup-Town-Translator-0.3.0-Windows-x64-Setup.zip
```

| Platform | ZIP size in bytes | SHA-256 |
| --- | ---: | --- |
| macOS arm64 | 48,793,037 | `78996d3a9808ff231418d67d73612f51a3ba7c3cdd83bc67e5a3234363eb231c` |
| Windows x64 | 44,975,892 | `035cd59174adf629399e858b85f944e888d22e9380d031470da35bc51a7e003f` |

Use `shasum -a 256` on macOS or `Get-FileHash -Algorithm SHA256` in PowerShell. The ZIPs were restored from the draft release and matched these exact sizes and SHA-256 values. Each ZIP contains one installer and a root `vnrevival-release.json` binding the installer to the version, platform and source commit.

## Rebuild from source

Use CPython 3.12.15 for the target architecture and Node.js 22.23.3 with npm. Freeze the macOS app on Apple silicon and the Windows app with x64 Python on Windows. The macOS recipe uses `sips`, `pkgbuild` and `productbuild`. Windows packaging needs NSIS. The archived installer used NSIS 3.13. Its packaging step can also run on macOS against files frozen on Windows.

From a clean checkout, create and activate a fresh virtual environment.

```sh
python -m pip install -r realtime/requirements-build.txt
npm ci
npm test
python -B realtime/build_installer.py freeze dist/frozen
```

Run the matching packaging command.

```sh
python -B realtime/build_installer.py macos dist --frozen dist/frozen
python -B realtime/build_installer.py windows dist --frozen dist/frozen
```

The build recipe pins and verifies the bundled Node.js archive. The icon, updater, runtime, and embedded glossary needed for a fresh build are tracked. To produce a VN Revival ZIP, package with `--site-commit <full-build-commit>` from the matching clean checkout after pushing that commit. Fresh builds can have different packaging timestamps and signatures. Use the recovery ZIPs for the exact published bytes.

## Reference game and acceptance

The [developer's v14 desktop release](https://subscribestar.art/posts/2819594) provides the original game used for acceptance. The WEBP RAR is 1,171,792,475 bytes and its SHA-256 is `1dff491f14cd13dde9807927e169302c1f46f518e3a3fe6b5944316f4b2e2bc8`. The [project README](../README.md) documents the pinned acquisition and extraction path for v14 game testing. The installer build uses the tracked icon and source files. The installed launcher checks the developer's current release feed when it runs.

The exact Windows ZIP was unpacked and installed in Windows 11 in Parallels. It opened v14 with the translator and minimized the launcher. The macOS ZIP's package payload and application signature were checked. Separate macOS runtime testing verified resuming and authenticating an official v14 archive, opening the local game and minimizing. The [translator README](../realtime/README.md) records earlier gameplay coverage.

VN Revival owns the public pages, release receipts and gallery. The Syrup Town glossary and its translations are in `data/games/syrup-town` in the [SiteForMods repository](https://github.com/Master1C8/SiteForMods).
