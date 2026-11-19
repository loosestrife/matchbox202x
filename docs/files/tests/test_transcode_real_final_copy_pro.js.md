# tests/test_transcode_real_final_copy_pro.js

## Purpose

Real (not in-process) integration test of the Flammenwerfer "send file to DLNA device" path. It generates a 2-second XviD/MP3 `.avi` test file with FFmpeg, brings up the full stack (Xvfb, cool-service-lighter HTTP bridge, cool-transcoder daemon, dlna-bridge with a mock device), then runs the **actual** `final-copy-pro.js` CLI to send the AVI to the mock DLNA device — asserting the CLI reports success and the live transcode window elapses.

Unlike `test_transcode_mock_flammenwerfer.js` (mocked intents) and `test_transcode_pipeline.py` (in-process Python), this test exercises the real end-to-end wiring: real CLI, real HTTP router, real `ws://.../xaudio` IPC subscriptions, real fd-passing payloads.

## Role in the architecture

Covers the full chain in the monorepo for an unsupported-format send:

1. `final-copy-pro.js` (root) builds the `fs.SendTo` xintent with an fd-rights `xblobPayload` and POSTs it through the HTTP bridge.
2. `cool-service-lighter/index.js` (router on `PORT`/`XINTENT_PORT`) dispatches the intent to the registered DLNA bridge.
3. `dlna-bridge/dlna_xintent_bridge.py` (started with `--mock-device`) probes the mock Samsung TV, finds XviD unsupported, and hands off to `cool-transcoder/cool_transcoder.py` for live transcoding to a DLNA-friendly stream.

It is step 8 in `tests/run_all_tests.sh` (after the mock transcode test), run under `xvfb-run -a` with `PORT=12355`/`XINTENT_PORT=12355`.

## Key exports / API

No exports — standalone CLI script (CommonJS, `require`). Internal pieces:

- `pollHttpReady(maxTimeoutMs = 20000)` — polls `GET http://localhost:<port>/matchbox202x.js` until 200 (the router advertises the matchbox client bundle at that path).
- `httpRequest(method, urlPath)` — minimal `http.request` helper returning `{ statusCode, body }`.
- `generateTestXvidAvi(outputPath)` — `execSync` ffmpeg one-liner producing the same XviD AVI as the Python test (`testsrc` 320x240@10fps + sine 1kHz, `-c:v mpeg4 -vtag XVID -c:a mp3`), into `/tmp/fcp_real_xvid.avi`.
- `cleanup()` — SIGKILLs transcoder/DLN/lighter/Xvfb, `fuser -k` on `HTTP_PORT`, `8088`, `8089`, `pkill -f` the two Python bridges, deletes the test AVI, 300 ms settle.
- `runTest()` — the sequence below; top-level `runTest().catch(...)` exits 1 on error.

## Dependencies

Imports:
- Node built-ins only: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path`, `fs`.

Used by:
- `tests/run_all_tests.sh` (step 8, after `test_transcode_mock_flammenwerfer.js`): `bun tests/test_transcode_real_final_copy_pro.js` with `PORT=12355`/`XINTENT_PORT=12355` under `xvfb-run -a`.

External processes it spawns (all required at runtime):
- `Xvfb :98` (1280x1024x24) — then `process.env.DISPLAY = ':98'`.
- `bun ../cool-service-lighter/index.js` — HTTP bridge; env `PORT`/`XINTENT_PORT` = `HTTP_PORT` (default `PORT || XINTENT_PORT || 12355`).
- `uv run python3 ../cool-transcoder/cool_transcoder.py --port 8088 --server ws://localhost:<HTTP_PORT>/xaudio`.
- `uv run python3 ../dlna-bridge/dlna_xintent_bridge.py --mock-device --server ws://localhost:<HTTP_PORT>/xaudio` (env `MOCK_DLNA_DEVICE=1`).
- `bun ../final-copy-pro.js --intent fs.SendTo --app <dlnaAppId> /tmp/fcp_real_xvid.avi` — the real CLI under test.

## Notes

- Target discovery (step 5): polls `GET /api/tags` for up to 10 s, parses `intents['fs.SendTo']`, and picks the first app ID starting with `dlna-` that is **not** `dlna-bridge` itself — i.e., the mock device's advertised app ID. Fails fast with "Should find advertised DLNA app starting with dlna-" otherwise.
- Fixed ports: transcoder `8088`, DLNA media server `8089` (both pre-`fuser -k`'d before spawn, matching what the Python bridges bind by default); the HTTP bridge port is env-driven (12355 in the test harness).
- Global hard timeout is 45 s (`GLOBAL_TIMEOUT_MS`): on fire, `cleanup()` runs and the process exits 1.
- Success assertion is intentionally light: `fcpOutput` must contain `'Successfully sent'` from the real CLI, then a 3500 ms wait for live transcode processing, then exit 0. It does not ffprobe the transcode output (that's the Python test's job) — this test validates CLI + router + IPC + discovery wiring, not codec correctness.
- `stdio: 'inherit'` on the two Python daemons means their logs stream into the harness output; `stdio: 'ignore'` on lighter and Xvfb keeps noise down.
- Idempotent-ish start: `cleanup()` is also the pre-test scrub (kills stale daemons on 8088/8089/bridge port before spawning), so re-runs don't collide.
