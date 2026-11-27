# tests/test_atd_process_text_bible.js

## Purpose
End-to-end Android ATD `PROCESS_TEXT` long-tap test: long-taps the text `[Mt 28:20]` in a textbox inside Flammenwerfer on the ATD device, taps "XIntent Action 2" in Android's floating selection toolbar, and asserts `cool-bible` pulls Matthew 28:20 into the textbox in place of the bracketed reference.

## Role in the architecture
Proves the Android PROCESS_TEXT (long-tap selection) flow reaches the desktop session: the "XIntent Action 2" target app is set to `cool-bible` (`XIntentPreferences.setTargetApp(context, 2, "cool-bible")`), so the phone's `ProcessTextActivity` routes the selection through the XINTENT bridge to the `cool-bible` daemon running on the desktop, which resolves the bracketed reference `[Mt 28:20]` and returns the verse; Flammenwerfer replaces the reference in its textbox. The orchestrator first unit-verifies the `cool-bible` lookup directly, then drives the full device path via `adb shell am instrument` against the Android-side `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ProcessTextBibleEspressoTest`.

## Key exports / API
- No exports; self-running `runTest()` with a 90 s global timeout and full `cleanup()` (SIGTERM/SIGKILL of espresso/bible/lighter/Xvfb/spawned-emulator children, `fuser -k $PORT/tcp`).
- Steps / assertions:
  1. Unit-verify `cool-bible/bible.js`: `lookupReferenceFormatted('[Mt 28:20]')` must return "Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen."
  2. Boot ATD emulator AVD (`flammenwerfer_atd`) headless via `/home/user/Android/Sdk/emulator/emulator` if `adb devices` shows no `emulator-` device (waits up to 60 s for `sys.boot_completed=1`); then `adb reverse tcp:$PORT tcp:$PORT`.
  3. Start Xvfb `:98` (1280x1024x24), `cool-service-lighter/index.js` on `PORT`/`XINTENT_PORT`=$PORT (poll `GET /api/tags`, 20 s cap), then the `cool-bible/index.js` daemon (800 ms settle).
  4. Launch `ProcessTextBibleEspressoTest#longTapProcessTextAction2PullsMt2820IntoTextbox` on the emulator via `adb shell am instrument -w -r -e class … -e serverUrl http://127.0.0.1:$PORT -e hostname user-phone org.xintent.flammenwerfer.test/androidx.test.runner.AndroidJUnitRunner`; capture its stdout.
  5. Assert the Espresso output contains `OK (1 test)`.
- Android side (what `ProcessTextBibleEspressoTest` asserts): the Flammenwerfer textbox is filled with "Great Commission: [Mt 28:20]"; a long-tap raises the floating PROCESS_TEXT toolbar and "XIntent Action 2" is clickable (directly, or via the "More" overflow); within 15 s the textbox text contains the full verse, with a final Espresso check that the display reads `containsString("Great Commission: 20")` plus the verse.

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path` (Node core only); requires `../cool-bible/bible.js` at runtime for the unit check.
- Used by: nothing — standalone; not invoked by `tests/run_all_tests.sh` or `.github/workflows/test.yml`.
- Drives: `cool-service-lighter/index.js`, `cool-bible/index.js` + `cool-bible/bible.js`, the Android `Flammenwerfer` app + `ProcessTextBibleEspressoTest` (via `adb shell am instrument`), Xvfb, the ATD emulator.

## Notes
- Heaviest-tier test: requires Xvfb, Android SDK at `/home/user/Android/Sdk` (hardcoded `adb` and `emulator` paths), and a pre-created ATD emulator AVD named `flammenwerfer_atd` with the Flammenwerfer + androidTest APKs already installed (unlike `test_atd_data_transfer.js`, this test does not reinstall the APKs).
- Env vars: `PORT`/`XINTENT_PORT` (default 12358), `XVFB_DISPLAY` (default `:98`), `ATD_AVD_NAME` (default `flammenwerfer_atd`), `DEBUG_LOGS` (inherit child stdio).
- Run with `bun tests/test_atd_process_text_bible.js` from the repo root. Kills anything on `$PORT/tcp` at start; `fuser` required for that.
- Exits 0/1; 90 s global timeout forces cleanup and exit 1.
