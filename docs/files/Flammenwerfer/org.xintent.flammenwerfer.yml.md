# Flammenwerfer/org.xintent.flammenwerfer.yml

## Purpose
F-Droid-style app metadata and build recipe for Flammenwerfer, keyed by the app's package name `org.xintent.flammenwerfer`. It describes the app, its license, and how to build a release APK from the monorepo.

## Role in the architecture
Flammenwerfer is the Android bridge app of the matchbox202x platform — it hangs the phone off the X session, routes XINTENT intents, plays XAUDIO, and stores XBLOBs. This file lets an F-Droid-style build farm (or any CI following F-Droid conventions) check out the monorepo, build the `Flammenwerfer` Gradle subdir, and publish the resulting APK, and to track releases via git tags. It is the distribution-side complement to the manual "run flammenwerfer on your phone" onboarding in `README.md`.

## Key exports / API
- `Categories`: `System`, `Connectivity`.
- `License`: `MIT`.
- `AuthorName`: `XIntent Project`.
- `SourceCode`: `https://github.com/xintent/Flammenwerfer`.
- `IssueTracker`: `https://github.com/xintent/Flammenwerfer/issues`.
- `AutoName`: `Flammenwerfer`.
- `Builds` (single entry):
  - `versionName: '0.1.6'`, `versionCode: 1`.
  - `commit: f2525d256222655dbbb9f8b92a17fadd6ed6a9ac` — git commit to build.
  - `subdir: Flammenwerfer` — the Android Gradle project lives in this subdirectory of the checkout.
  - `prebuild`: `rm -f ../package.json` — deletes the monorepo-root `package.json` (the Bun/Node service manifest with express/ws/x11 deps) from the build tree before building.
  - `gradle: [yes]` — build with Gradle (i.e., run the wrapper/Gradle in the subdir).
- `AutoUpdateMode: Version` — derive the new version from the `versionName`.
- `UpdateCheckMode: Tags` — detect new releases from git tags.
- `CurrentVersion: '0.1.6'`, `CurrentVersionCode: 1`.

## Dependencies
- Imports: none (standalone YAML; references the `Flammenwerfer` subdir, the root `package.json`, and external GitHub URLs).
- Used by: nothing inside the repo (no in-repo references found); consumed by F-Droid/CI tooling outside the repo.

## Notes
- Because `subdir: Flammenwerfer` means the build runs inside the monorepo, the `prebuild` step removes the root `package.json` so the non-Android Node/Bun service manifest does not interfere with the Android build environment (no `bun install` / node tooling is needed to build the APK).
- `UpdateCheckMode: Tags` + `AutoUpdateMode: Version` means a new tag whose `versionName` changes regenerates the `Builds` entry; the pinned `commit` must be a commit that exists on the `SourceCode` remote.
- Versioning is hand-kept in sync: `Builds[].versionName`/`versionCode` and `CurrentVersion`/`CurrentVersionCode` all say 0.1.6 / 1.
