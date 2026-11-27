# tests/test_atd_data_transfer.js

## Purpose
End-to-end Android ATD data-transfer test: verifies Flammenwerfer advertises `ui.Copy` and `fs.SendTo`, receives desktop transfers sent from the real desktop via `final-copy-pro.js` (one `ui.Copy` text transfer, one `fs.SendTo` binary PNG file transfer), and that the phone pops Android notifications and the Incoming Data Transfer (Save/Share/Copy) screen handles the received data.

## Role in the architecture
Deepest E2E proof of the incoming data-transfer path: desktop-side `final-copy-pro.js` issues real X11/XINTENT copies (`ui.Copy` text, `fs.SendTo` file); the PNG bytes ride as an XBLOB in the blob field of the `fs.SendTo` message, NAT'd through the `cool-http-bridge` into the ATD emulator, where `Flammenwerfer` posts "Data transfer request (…)" notifications and the instrumented test drives `DataTransferActivity`'s Save/Share/Copy UI against Android clipboard/SAF/share intents. It orchestrates the whole environment: the ATD emulator, Xvfb, `cool-service-lighter` (xbus-daemon + cool-http-bridge), and the Android-side `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/DataTransferInstrumentedTest` (launched via `adb shell am instrument`).

## Key exports / API
- No exports; self-running `runTest()` with a 120 s global timeout and full `cleanup()` (SIGTERM/SIGKILL of instrumented/lighter/Xvfb/spawned-emulator children, `fuser -k $PORT/tcp`).
- Steps / assertions:
  1. Boot ATD emulator AVD (`flammenwerfer_atd`) headless via `/home/user/Android/Sdk/emulator/emulator` if `adb devices` shows no `emulator-` device (waits up to 60 s for `sys.boot_completed=1`); then `adb reverse tcp:$PORT tcp:$PORT`; reinstall `app-debug.apk` + `app-debug-androidTest.apk` from `Flammenwerfer/app/build/outputs/apk/{debug,androidTest/debug}` and `pm grant org.xintent.flammenwerfer android.permission.POST_NOTIFICATIONS`.
  2. Start Xvfb `:98` (1280x1024x24) and `cool-service-lighter/index.js` on `PORT`/`XINTENT_PORT`=$PORT; poll `GET /api/tags` for bridge readiness (20 s cap).
  3. Launch `DataTransferInstrumentedTest#advertiseAndHandleUiCopyAndFsSaveAsDataTransfers` on the emulator via `adb shell am instrument -w -r -e class … -e serverUrl http://127.0.0.1:$PORT -e hostname user-phone org.xintent.flammenwerfer.test/androidx.test.runner.AndroidJUnitRunner`; capture its stdout.
  4. Poll `GET /api/tags` (25 s cap) until `intents['ui.Copy']` and `intents['fs.SendTo']` both include `user-phone:flammenwerfer`.
  5. Desktop: `bun final-copy-pro.js --intent ui.Copy --app user-phone:flammenwerfer --echo "Hello from desktop ui.Copy 2026!"` (real X11 + XBLOB copy path).
  6. Desktop: write a 33-byte minimal 1x1 PNG to `/tmp/test_transfer_sample.png` (in-memory buffer), then `bun final-copy-pro.js --intent fs.SendTo --app user-phone:flammenwerfer /tmp/test_transfer_sample.png`.
  7. Await the instrumented test exit; assert its output contains `OK (1 test)`.
- Android side (what `DataTransferInstrumentedTest` asserts): `/api/tags` advertisement; pending `ui.Copy` transfer + "Data transfer request (ui.Copy)" notification with contentIntent; `DataTransferActivity` shows the text and Save/Share/Copy, tapping Copy puts the exact text into the Android clipboard; pending `fs.SendTo` transfer for `test_transfer_sample.png` + notification; `DataTransferActivity` for the file, tapping Copy puts a readable FileProvider URI into the clipboard whose first 16 bytes match the PNG header; `buildCreateDocumentIntent` is `ACTION_CREATE_DOCUMENT` (`image/png`, `CATEGORY_OPENABLE`, `EXTRA_TITLE=test_transfer_sample.png`); `buildShareChooserIntent` is `ACTION_CHOOSER` wrapping an `ACTION_SEND` with `FLAG_GRANT_READ_URI_PERMISSION` and a PNG-header-readable `EXTRA_STREAM`; `materializeTransfer` + `saveTransferToUri` write the PNG to `cache/saved_test_output.png`.

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `fs`, `http`, `path` (Node core only).
- Used by: nothing — standalone; not invoked by `tests/run_all_tests.sh` or `.github/workflows/test.yml`.
- Drives: `cool-service-lighter/index.js`, `final-copy-pro.js` (repo root, real X11 desktop path), the Android `Flammenwerfer` app + `DataTransferInstrumentedTest` (via `adb shell am instrument`), Xvfb, the ATD emulator.

## Notes
- Heaviest-tier test: requires Xvfb, Android SDK at `/home/user/Android/Sdk` (hardcoded `adb` and `emulator` paths), a pre-created ATD emulator AVD named `flammenwerfer_atd`, and prebuilt `Flammenwerfer/app/build/outputs/apk/debug/app-debug.apk` + `.../androidTest/debug/app-debug-androidTest.apk`.
- Env vars: `PORT`/`XINTENT_PORT` (default 12358), `XVFB_DISPLAY` (default `:98`), `ATD_AVD_NAME` (default `flammenwerfer_atd`), `DEBUG_LOGS` (inherit child stdio).
- Run with `bun tests/test_atd_data_transfer.js` from the repo root. Kills anything on `$PORT/tcp` at start; `fuser` required for that.
- Exits 0/1; 120 s global timeout forces cleanup and exit 1.
