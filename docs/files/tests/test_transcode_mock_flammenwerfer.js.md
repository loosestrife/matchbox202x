# tests/test_transcode_mock_flammenwerfer.js

## Purpose
Integration test mocking the Flammenwerfer app sending a generated XviD AVI video through the full transcode pipeline: upload as XBLOB → discover mock DLNA device → `fs.SendTo` → `cool-transcoder` live-transcodes → `dlna-bridge` hosts the result over HTTP.

## Role in the architecture
Pairs with `test-flammenwerfer-dlna.js` (plain text media) and `test_transcode_real_final_copy_pro.js` (real clipboard copy). It verifies the README "personal distributed computing" media flow: an Android-style client pushes a file to the X session, the session routes `fs.SendTo` to the DLNA renderer, and `cool-transcoder` (XviD AVI → MPEG-TS, since the DLNA renderer wants MPEG) streams it back. Covers `PUT /blobs` (file upload with `Content-Disposition`), `GET /api/tags` discovery of the `dlna-*` app, `POST /intent/fs/SendTo`, and the transcoder + DLNA HTTP endpoints.

## Key exports / API
- No exports; self-running `runTest()`, 45 s global timeout.
- Setup: kill listeners on `$PORT`, `8088` (transcoder), `8089` (DLNA) tcp and `pkill -f dlna_xintent_bridge.py` / `cool_transcoder.py`; Xvfb `:98`; generate `/tmp/flammenwerfer_mock_xvid.avi` with `ffmpeg` (2 s, 320x240, mpeg4/XVID + mp3) — assert it exists; spawn `cool-service-lighter/index.js` (port default 12355) and poll `/matchbox202x.js`; spawn `cool-transcoder/cool_transcoder.py --port 8088 --server ws://localhost:$PORT/xaudio` via `uv run python3`; spawn `dlna-bridge/dlna_xintent_bridge.py --mock-device --server ws://localhost:$PORT/xaudio` (env `MOCK_DLNA_DEVICE=1`, 4 s settle).
- Test steps:
  1. `PUT /blobs` the AVI with `Content-Type: video/x-msvideo`, `X-XBlob-Type: File`, `Content-Disposition: inline; filename="simpsons_test.avi"`: assert **201** + `blobId`.
  2. Poll `GET /api/tags` (10 s) for a `dlna-*` app in `intents['fs.SendTo']`; assert found.
  3. `POST /intent/fs/SendTo?app=<dlnaAppId>` with `{intent, app, name: 'simpsons_test.avi', mimeType: 'video/x-msvideo', size, dataBlob}`: assert **200**.
  4. Wait 3.5 s for live transcode; probe `http://localhost:8089/files/file_0` (only logs the status — no assertion on its value).
- Pass prints `✅ [PASSED] Mock Flammenwerfer Transcode Integration Test completed successfully!`; exit 0/1.

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path`, `fs`.
- Used by: `tests/run_all_tests.sh` (step 7, `bun tests/test_transcode_mock_flammenwerfer.js`).
- Drives: `cool-service-lighter/index.js`, `cool-transcoder/cool_transcoder.py`, `dlna-bridge/dlna_xintent_bridge.py`.

## Notes
- Requires `ffmpeg`, `uv`, `fuser` on PATH; run with `bun tests/test_transcode_mock_flammenwerfer.js` (or `node`) from the repo root.
- Ports: `PORT`/`XINTENT_PORT` default 12355; transcoder HTTP fixed 8088; DLNA bridge HTTP fixed 8089.
- Spawns its own Xvfb `:98` unconditionally (no `xvfb-run` wrapper).
- Cleanup SIGKILLs all children, unlinks the AVI, frees the three ports, and `pkill`s both python daemons.
