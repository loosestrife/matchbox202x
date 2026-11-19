# .github/workflows/test.yml

## Purpose
GitHub Actions workflow that runs the automated test suites for the three runtime stacks in the monorepo: the Android app, the Node/Bun services, and the Python services.

## Role in the architecture
It is the monorepo's CI test gate, mirroring the polyglot split of the platform: the Kotlin `Flammenwerfer` client, the Node/Bun XINTENT service layer (exercised here through `cool-http-bridge`'s package-registry test), and the Python TTS service. It complements `build-apk.yml` (which builds the APK) by validating unit tests on push/PR.

## Key exports / API
Not a module. Key config entries:
- `name`: `Monorepo Automated Tests`.
- `on` triggers: `push` and `pull_request` to `main`/`master`.
- Jobs (all `ubuntu-latest`, run in parallel):
  - `test-android` ("Android App Unit Tests"): `actions/checkout@v4`, `actions/setup-java@v4` (zulu JDK 17), then `./gradlew :app:testDebugUnitTest --stacktrace` in `Flammenwerfer/`.
  - `test-node-services` ("Node.js Services Tests"): `actions/checkout@v4`, `oven-sh/setup-bun@v1`, `bun install`, then `bun test cool-http-bridge/test/services.test.js`.
  - `test-python-services` ("Python Services Tests"): `actions/checkout@v4`, `actions/setup-python@v5` (Python 3.11), then `python3 -m unittest discover -s cool-tts/tests`.

## Dependencies
- Imports: none (CI).
- Used by: GitHub Actions only; no in-repo code references it.

## Notes
- The Node job runs only `cool-http-bridge/test/services.test.js` (the package-registry / matchbox.toml test) — it does not run the broader `tests/` integration suite (e2e-pipeline, xblob, transcode, live-migrate), which require a live X session and are not part of this CI.
- The Python job discovers tests only under `cool-tts/tests`; the other Python trees (`dlna-bridge/`, `xdg-portal-bridge/`, `x11-promises/*.py`, `tests/*.py`) have no CI coverage here.
- Node dependencies are installed with `bun install` (Bun, not npm), matching the repo's Bun runtime; note `.gitignore` excludes `bun.lock`, so CI resolves dependencies fresh each run.
- Python is pinned to 3.11 via `setup-python@v5`.
