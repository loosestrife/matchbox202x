# tests/test-flammenwerfer-dlna.js

## Purpose
Integration test mocking the Flammenwerfer app talking to `cool-http-bridge` and the DLNA bridge: it uploads a media file as an XBLOB, discovers the mock DLNA renderer through `/api/tags`, sends it an `fs.SendTo` intent, and checks the DLNA bridge's HTTP server.

## Role in the architecture
Verifies the "hang your Android off your X session" extension over DLNA: the DLNA bridge (`dlna-bridge/dlna_xintent_bridge.py`) registers as a `dlna-*` app on the XINTENT bus (over `ws://localhost:$PORT/xaudio`), advertises `fs.SendTo`, and becomes a DLNA renderer that the phone-style client can push media to. It covers the XBLOB HTTP API (`PUT /blobs` with `X-XBlob-Type: File`), the bus advertisement registry (`GET /api/tags` → `intents['fs.SendTo']` / `apps`), and the intent-over-HTTP path (`POST /intent/fs/SendTo?app=<dlna-app-id>`).

## Key exports / API
- No exports; self-running `runTest()`, 45 s global timeout.
- Setup: kill stale listeners on `$PORT/tcp` and `8089/tcp`, `pkill -f dlna_xintent_bridge.py`; launch Xvfb `:98` (fall back to existing `$DISPLAY` or `:0`); spawn `cool-service-lighter/index.js` on `PORT`/`XINTENT_PORT` (default 12355); poll `GET /matchbox202x.js`; spawn the DLNA bridge via `uv run python3 dlna-bridge/dlna_xintent_bridge.py --mock-device --server ws://localhost:$PORT/xaudio` (cwd `dlna-bridge/`, env `MOCK_DLNA_DEVICE=1`); wait 4 s + 1.5 s for advertisement.
- Test steps:
  1. `PUT /blobs` with `Content-Type: text/plain`, `X-XBlob-Type: File` and a marker string: assert **201 Created** and a `blobId` in the JSON response.
  2. Poll `GET /api/tags` (up to 15 s) until a `dlna-*` app id (not `dlna-bridge` itself) appears in `apps` or `intents['fs.SendTo']`; assert it is found.
  3. `POST /intent/fs/SendTo?app=<dlnaAppId>` with payload `{intent: 'fs.SendTo', app, name: 'flammenwerfer_test_media.txt', mimeType: 'text/plain', size, dataBlob: blobId}`: assert **200**.
  4. After 1.5 s, probe `http://localhost:8089/` (the DLNA bridge's hosted-data HTTP server) and print the result; success = no exception. Prints `✅ [PASSED] Flammenwerfer DLNA Bridge integration test completed successfully!`.

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path`, `fs`.
- Used by: `tests/run_all_tests.sh` (step 4, `bun tests/test-flammenwerfer-dlna.js`).
- Drives: `cool-service-lighter/index.js`, `dlna-bridge/dlna_xintent_bridge.py`.

## Notes
- Port from `PORT`/`XINTENT_PORT`, default 12355; DLNA bridge HTTP server port is fixed at **8089**.
- Run with `bun tests/test-flammenwerfer-dlna.js` (or `node`) from the repo root; requires `uv` on PATH and `fuser`.
- Spawns its own Xvfb `:98` (no `xvfb-run` wrapper); if `Xvfb` is missing it falls back to `$DISPLAY` or `:0`.
- Step 4 does not assert a specific HTTP status from the DLNA server (it only logs the probe result), so it is a connectivity smoke check.
