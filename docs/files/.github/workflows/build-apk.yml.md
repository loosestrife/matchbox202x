# .github/workflows/build-apk.yml

## Purpose
GitHub Actions workflow that builds the Flammenwerfer Android app (the phone-side XINTENT client) as a debug APK and publishes it as a workflow artifact, and as a GitHub release when a version tag is pushed.

## Role in the architecture
This is the only CI that produces the Android artifact. It builds `Flammenwerfer/` (the Kotlin app that hangs a phone off the X session and sends/receives intents via `xintent_bridge.js` in its assets). The APK is the deliverable for the "run flammenwerfer on your phone" step of the platform's usage flow; the Node/Python services are not built here (see `test.yml`).

## Key exports / API
Not a module. Key config entries:
- `name`: `Build and Upload Flammenwerfer APK`.
- `on` triggers: `push` to `main`/`master`, `push` on tags `v*`, `pull_request` to `main`/`master`, `workflow_dispatch`.
- Job `build-apk` on `ubuntu-latest`, `permissions: contents: write`.
- Steps:
  - `actions/checkout@v4`
  - `actions/setup-java@v4` (zulu JDK 17)
  - `gradle/actions/setup-gradle@v3`
  - `chmod +x gradlew` (in `Flammenwerfer/`)
  - `./gradlew :app:assembleDebug --stacktrace` (in `Flammenwerfer/`)
  - Prepare named APK: `TAG_NAME="${GITHUB_REF_NAME:-latest}"`, finds first `*.apk` under `Flammenwerfer/app/build/outputs/apk/debug/`, copies to `Flammenwerfer-${TAG_NAME}.apk`, exports `NAMED_APK` via `$GITHUB_ENV`.
  - `actions/upload-artifact@v4` named `${{ env.NAMED_APK }}`, `if-no-files-found: error`.
  - `softprops/action-gh-release@v2` (only when `startsWith(github.ref, 'refs/tags/')`), name `Flammenwerfer ${{ github.ref_name }}`, `draft: false`, `prerelease: false`.

## Dependencies
- Imports: none (CI).
- Used by: GitHub Actions only; no in-repo code references it.

## Notes
- Builds the **debug** variant (`:app:assembleDebug`), not release — the APK is the debug build.
- The release step is gated on tag refs, so only `v*` tag pushes create a GitHub Release; branch/PR pushes only produce the artifact.
- `TAG_NAME` falls back to `latest` when not on a tag, so non-tag builds are named `Flammenwerfer-latest.apk`.
- Artifact name equals the APK filename (`Flammenwerfer-${TAG_NAME}.apk`), and `if-no-files-found: error` fails the build if no APK is found.
