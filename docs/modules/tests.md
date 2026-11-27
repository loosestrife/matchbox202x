# tests — Integration/E2E test suite for the XINTENT/XBLOB/XChannel platform

## Overview
`tests/` is the monorepo's integration and end-to-end test suite, exercising the whole platform against live X sessions: XINTENT intent routing, XBLOB fd-rights/ReadableStream payloads, XChannel live migration, the Flammenwerfer Android bridge, and the DLNA/transcode media path. Each test is a standalone script that brings up the services under test (`cool-service-lighter`, daemons, bridges) and drives them through real X11, HTTP, WebSocket, and PTY paths. Together the suite acts as the executable spec for `polyfills.md` (XBLOB stream semantics, the 5-step XHtml live-migration protocol).

## Key files
- `tests/run_all_tests.sh` — Bash harness: runs the 11 in-scope tests sequentially under one `xvfb-run -a`
- `tests/test-xblob.js` — XBlob control-plane unit tests: registry invariants, GC, host announce, migration atomicity
- `tests/test_zero_copy_append_paste.js` — zero-copy fd-rights clipboard copy/paste plus live append-and-repaste
- `tests/test_final_copy_send_to.js` — `fs.SendTo` fd transfer from `final-copy-pro.js` into `cool-clips`
- `tests/test-flammenwerfer-dlna.js` — Flammenwerfer mock → DLNA bridge: blob upload, `/api/tags` discovery, `fs.SendTo`
- `tests/test-e2e-pipeline.js` — E2E copy/paste in both `ui.Paste` modes plus TTS → XAudio playback
- `tests/test_transcode_mock_flammenwerfer.js` — XviD AVI upload → `cool-transcoder` live transcode → DLNA hosting
- `tests/test_transcode_real_final_copy_pro.js` — the real `final-copy-pro.js` CLI through the same transcode stack
- `tests/test_xhtml_live_migrate.js` — `xhtml.LiveMigrate` E2E: cork, channel redirect, WebSocket reattach replay, Firefox hydration
- `tests/test_cool_terminal.js` — `term.GetOutStream` PTY round trip over the X11 path and the HTTP 80x24 card path
- `tests/test_cool_terminal_live_migrate.js` — 3-hop card migration (laptop → desktop → in-process mock Flammenwerfer WS client)
- `tests/test_atd_espresso_live_migrate.js` — 3-hop migration into a real Android ATD emulator with Espresso assertions (standalone)
- `tests/test_atd_data_transfer.js` — incoming data-transfer E2E on a real ATD emulator: desktop `ui.Copy`/`fs.SendTo` via `final-copy-pro.js` → notification → Save/Share/Copy screen (standalone)
- `tests/test_atd_process_text_bible.js` — long-tap PROCESS_TEXT E2E on a real ATD emulator: `[Mt 28:20]` → "XIntent Action 2" → `cool-bible` pulls the verse into the textbox (standalone)
- `tests/test_transcode_pipeline.py` — in-process Python transcode simulation with ffprobe codec validation (standalone)
- `tests/test_fd_rights_python.py` — Python `XIntentXlibClient` fd-rights blob read over the xblob socket
- `tests/test_readablestream_blob_promotion.py` — ReadableStream vs BufferedReadableStream promotion semantics plus transcode → DLNA streaming (standalone)
- `tests/mock-tts.js` — mock TTS daemon (not a test): advertises `ui.TextToSpeech`, replies with generated silent-WAV blobs

## Architecture / how it works
Eleven of the 18 files are orchestrated by `run_all_tests.sh` (its listed step order), all sharing one Xvfb display and port 12355, each test self-cleaning its children before exit. The suite is layered: unit-level (`test-xblob.js` drives the registry singleton directly, no X needed), protocol-level (fd-rights clipboard round trips, XChannel SYN/FIN control words, multipart frame framing), and full E2E (the live-migration tests drive headless Firefox via WebDriver and assert on hydrated DOM, localStorage, and NAT'd blob ids). The in-process mock Flammenwerfer WS client in `test_cool_terminal_live_migrate.js` emulates the Android phone bridge, while `test_atd_espresso_live_migrate.js` performs the same flow against a real ATD emulator; the two newest ATD orchestrators are standalone siblings of the same family — `test_atd_data_transfer.js` exercising the incoming data-transfer flow (desktop `ui.Copy`/`fs.SendTo` → Android notification → Save/Share/Copy screen) and `test_atd_process_text_bible.js` exercising the cool-bible `PROCESS_TEXT` long-tap flow (`[Mt 28:20]` → "XIntent Action 2" → verse pulled into the textbox). Python tests run under `uv run python3` and verify the `x11-promises` Python client (`xintent_xlib.py`) plus the dlna-bridge/cool-transcoder services in-process.

## Run / build / test
- Full suite: `bash tests/run_all_tests.sh` (requires `xvfb-run`, `bun`, `uv` on PATH; the repo must live at `/home/user/matchbox202x` due to absolute paths)
- Individual tests: `bun tests/<file>.js` or `uv run python3 tests/<file>.py` from the repo root
- Standalone only (not in `run_all_tests.sh`): `test_atd_espresso_live_migrate.js`, `test_atd_data_transfer.js`, `test_atd_process_text_bible.js` (the ATD orchestrators; need Android SDK + AVD `flammenwerfer_atd`, port default 12358, timeouts 120 s (live migrate, data transfer) / 90 s (process text bible); the data-transfer test also needs the `final-copy-pro.js` X11 desktop path), `test_readablestream_blob_promotion.py`, `test_transcode_pipeline.py`
- Ports/env: `PORT`/`XINTENT_PORT` default 12355 (live-migrate tests default 12358); transcoder 8088 and DLNA 8089 are fixed; tests spawn their own Xvfb (`:97`–`:100`) or reuse the shared display

## Dependencies
- Depends on: `x11-promises` (JS `xintent`/`x11-promises` and Python `xintent_xlib`), `xbus-daemon`, `cool-service-lighter`, `cool-terminal`, `cool-xhtml-runtime`, `cool-clips.js`, `final-copy-pro.js`, `dlna-bridge`, `cool-transcoder`; external: Xvfb, Firefox + geckodriver, ffmpeg/ffprobe, `bun`, `uv`, `fuser`, Android SDK (ATD test)
- Depended on by: nothing — leaf module; not referenced by `package.json` scripts or `.github/workflows/test.yml`

## Notes
- `run_all_tests.sh` and `test_fd_rights_python.py` hardcode absolute `/home/user/matchbox202x/...` paths
- Some tests spawn their own Xvfb and `fuser -k` stale listeners on their ports at start; `mock-tts.js` is a long-running daemon spawned by `test-e2e-pipeline.js`, never run directly by the harness
- A few assertions are intentionally light (e.g. `test_final_copy_send_to.js` only checks the pipeline completed); timing-sensitive assertions in `test_readablestream_blob_promotion.py` can be flaky on loaded hosts
- The three ATD orchestrators (`test_atd_espresso_live_migrate.js`, `test_atd_data_transfer.js`, `test_atd_process_text_bible.js`) are the heaviest: 120 s global timeout (live migrate, data transfer) / 90 s (process text bible), boot the emulator itself if `adb devices` shows none, and hardcode `/home/user/...` paths (the Android SDK `adb`/`emulator` binaries, plus repo-absolute `final-copy-pro.js`/APK paths in the data-transfer test)
