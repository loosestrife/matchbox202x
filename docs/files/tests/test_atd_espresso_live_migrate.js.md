# tests/test_atd_espresso_live_migrate.js

## Purpose
End-to-end 3-hop live migration test: it migrates a `cool-terminal` XHTML card from `user-laptop` (Xvfb `:98` Firefox) to `user-desktop` (Xvfb `:99` Firefox) and then to `user-phone:flammenwerfer` running in an Android ATD emulator, where an Espresso Web instrumentation asserts the card still works.

## Role in the architecture
The deepest E2E proof of the XHtml live migration protocol (see `polyfills.md`): it exercises `xhtml.LoadCard`, `sys.LiveMigrate`/`LiveMigrateResponse`/`LiveMigrateCommit`, channel redirection/NAT, and XBLOB transfer across two X buses and one HTTP/WebSocket bridge into Android. It orchestrates the full environment: two Xvfb displays, `cool-service-lighter` (xbus-daemon + cool-http-bridge + cool-terminal + `user-laptop:cool-xhtml-runtime`), a second `cool-xhtml-runtime` for `user-desktop`, and the Android emulator, then drives Firefox through the WebDriver endpoints returned by the runtime. It is the JS orchestrator for the Android-side `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/LiveMigrateEspressoWebTest` (launched via `adb shell am instrument`).

## Key exports / API
- No exports; self-running `runTest()` with a 120 s global timeout and full `cleanup()` (kills child processes, `pkill -9 -f geckodriver`, `pkill -9 -f xhtml-ff-`, `rm -rf /tmp/xhtml-ff-*`, `fuser -k $PORT/tcp`).
- Steps / assertions:
  1. Boot ATD emulator AVD (`flammenwerfer_atd`) via Android SDK `emulator` if `adb devices` shows no `emulator-` device (waits up to 60 s for `sys.boot_completed=1`); then `adb reverse tcp:$PORT tcp:$PORT`.
  2. Start Xvfb `:98` (laptop) and `:99` (desktop) at 1280x1024x24.
  3. Start `cool-service-lighter/index.js` on `:98` (`XINTENT_HOST=user-laptop`, `XHTML_WEBDRIVER=1`); poll `GET /matchbox202x.js` for bridge readiness.
  4. Start `cool-xhtml-runtime/index.js --host user-desktop --display :99 --webdriver` (child env keeps `DISPLAY=:98` so it registers on the laptop bus).
  5. Launch `LiveMigrateEspressoWebTest#receiveMigratedCoolTerminalAndInteractViaEspressoWeb` on the emulator via `adb shell am instrument` with `serverUrl=http://127.0.0.1:$PORT` and `hostname=user-phone`; capture its stdout.
  6. Poll `GET /api/tags` until `intents['sys.LiveMigrate']` includes `user-laptop:cool-xhtml-runtime`, `user-desktop:cool-xhtml-runtime`, and `user-phone:flammenwerfer` (assert all three registered).
  7. `POST /intent/xhtml/LoadCard?app=user-laptop:cool-xhtml-runtime` (SYN channel) loading card `cool-terminal`/`index`; assert `status === 'ok'`, capture `cardWin`, `webdriverUrl`, `webdriverSessionId`.
  8. Via WebDriver, wait for PTY connection (`Connected to /dev/pts/` + ≥2 held blobs), type `export MIGRATE_SECRET=4242; echo "LAPTOP_PTY_OK:$MIGRATE_SECRET"`; assert `LAPTOP_PTY_OK:4242` appears.
  9. Hop 1: `window.xhtml.liveMigrate('user-desktop:cool-xhtml-runtime')` (async WebDriver); assert success and new remote card window. Poll `GET /api/debug/xaudio` until that window has `webdriverUrl` + `hydratedReport`.
  10. On `:99`, type `echo "DESKTOP_PTY_AFTER:$((MIGRATE_SECRET + 758))"`; assert `DESKTOP_PTY_AFTER:5000` (proves PTY state/env survived migration).
  11. Hop 2: select `user-phone` in `#xhtml-migrate-host-select` (or fill `#xhtml-migrate-host-input`), then `window.xhtml.liveMigrate('user-phone:cool-xhtml-runtime')`; assert success, log `res.transferredBlobs` (NATted blob ids).
  12. Await the Espresso instrumentation exit; assert its output contains `OK (1 test)` (the Android side asserts the migrated card's DOM/NAT badges and that a typed command yields `ATD_ESPRESSO_WEB_OK:5822`).

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path` (Node core only).
- Used by: listed in `modules` (line ~111). Not invoked by `tests/run_all_tests.sh` or `.github/workflows/test.yml` — standalone. Cross-referenced by `docs/files/cool-terminal/*`, `docs/files/cool-xhtml-runtime/*`, and `docs/files/Flammenwerfer/.../LiveMigrateEspressoWebTest.kt.md`.
- Drives: `cool-service-lighter/index.js`, `cool-xhtml-runtime/index.js`, `x11-promises` (transitively via the daemons), the Android `Flammenwerfer` test app.

## Notes
- Heaviest test in the repo: requires Xvfb, Firefox + geckodriver (WebDriver), Android SDK at `/home/user/Android/Sdk` (hardcoded `adb` and `emulator` paths), and a pre-created ATD emulator AVD named `flammenwerfer_atd`.
- Env vars: `PORT`/`XINTENT_PORT` (default 12358), `LAPTOP_XVFB_DISPLAY` (default `:98`), `DESKTOP_XVFB_DISPLAY` (default `:99`), `ATD_AVD_NAME` (default `flammenwerfer_atd`), `DEBUG_LOGS` (inherit child stdio).
- Run with `bun tests/test_atd_espresso_live_migrate.js` (or `node`) from the repo root. Kills anything on `$PORT/tcp` at start; `fuser` required for that.
- Exits 0/1; 120 s global timeout forces cleanup and exit 1.
