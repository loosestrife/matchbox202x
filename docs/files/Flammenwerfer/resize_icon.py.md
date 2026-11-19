# Flammenwerfer/resize_icon.py

## Purpose
One-off Python helper that resizes the Flammenwerfer launcher icon source image into all Android density buckets (`mipmap-*`) as `ic_launcher.png` and `ic_launcher_round.png`.

## Role in the architecture
Flammenwerfer is the Android client app of the matchbox202x platform; Android requires launcher icons at fixed pixel sizes per screen density. This script generates those assets from the single master icon shipped under `fastlane/metadata/android/en-US/images/icon.png` (the Play-Store-style metadata image), so the app's icon in `app/src/main/res` stays consistent with the store listing image. It is a dev-time tool, not part of the Gradle build.

## Key exports / API
- `src = "/home/user/matchbox202x/Flammenwerfer/fastlane/metadata/android/en-US/images/icon.png"` — input icon (exists in the repo).
- `base_dest = "/home/user/matchbox202x/Flammenwerfer/app/src/main/res"` — output root.
- `sizes` — density → pixel map: `mdpi`=48, `hdpi`=72, `xhdpi`=96, `xxhdpi`=144, `xxxhdpi`=192.
- For each density, resizes to an exact square with `Image.Resampling.LANCZOS` and saves both `mipmap-<density>/ic_launcher.png` and `mipmap-<density>/ic_launcher_round.png` (PNG, RGBA).
- Prints `Icons generated successfully.` on success; `Error: <exception>` on failure (any exception is caught).

## Dependencies
- Imports: `sys`, `PIL.Image` (Pillow — external; not declared anywhere in the repo, so it must be installed in the Python environment).
- Used by: nothing in the repo (no build scripts reference it; it is listed only in the monorepo file inventory under `modules`).

## Notes
- **Hardcoded absolute paths** (`/home/user/matchbox202x/...`): the script only works from that exact checkout location — it is not portable to other machines or CI checkouts.
- Output files already exist committed under `app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/` (`ic_launcher.png`, `ic_launcher_round.png`), so re-running the script is how those tracked assets are refreshed.
- `import sys` is unused; the script never uses `sys`.
