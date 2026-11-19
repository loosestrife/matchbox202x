# tests/test-e2e-pipeline.js

## Purpose
E2E system integration pipeline test covering the copy/paste and audio paths: copy a payload via `final-copy-pro.js`, paste it as a web card through `ui.Paste` (both inline-multipart and `Prefer: return=minimal` modes), then run a TTS → XAudio playback round trip against the spawned `mock-tts` server.

## Role in the architecture
Exercises the "one bus many clients" intent flow from the README: XINTENT intents over HTTP (`POST /intent/ui/Paste`, `POST /intent/ui/TextToSpeech`, `POST /intent/xaudio/PlaySoundBlob`) with XBLOB as the payload carrier, including the two `ui.Paste` delivery modes described in `polyfills.md` (inline multipart stream vs. `Prefer: return=minimal` returning only the blob id, then explicit `GET /blobs/:id` + `DELETE /blobs/:id`). It is the orchestrator that brings up the whole local stack: optional Xvfb, `cool-service-lighter` (xbus-daemon + cool-http-bridge + xaudio-node), `cool-clips.js` clipboard daemon, and `mock-tts.js`, then acts as a mock web card client via HTTP.

## Key exports / API
- No exports; self-running `runE2EPipeline()` with 60 s global timeout, 20 s step exec timeout, 30 s HTTP request timeout.
- Steps / assertions:
  1. Launch Xvfb on `XVFB_DISPLAY` (default `:99`) if `USE_XVFB` set or `$DISPLAY` empty; else fall back to existing `$DISPLAY` (or `:0`).
  2. Spawn `cool-service-lighter/index.js` (env: `AUDIO_PLAYER_CMD='bun -e "setTimeout(() => process.exit(0), 100)"'` so the mock xaudio sink "plays" instantly); poll `GET /matchbox202x.js` for bridge readiness.
  3.5. Spawn `cool-clips.js` clipboard daemon.
  3.6. Spawn `mock-tts.js` daemon (2 s settle delay).
  4. `bun final-copy-pro.js --echo "E2E Integration Payload Mode A - <ts>"` (Copy, Mode A).
  5. `POST /intent/ui/Paste` (default mode): assert 200, ≥2 multipart parts (JSON frame + XBlob frame), body contains the payload text.
  6. Copy Mode B payload via `final-copy-pro.js --echo`.
  7. `POST /intent/ui/Paste` with `Prefer: return=minimal`: assert 200 and extract the attached blob id (multipart header `x-attached-blob-id` or from JSON).
  8. `GET /blobs/<hexBlobId>`: assert 200 and payload text present.
  9. `DELETE /blobs/<hexBlobId>`: assert 200 and JSON `status === 'ok'`.
  10. `POST /intent/ui/TextToSpeech?app=mock-tts-server` with `text: 'Hello E2E Audio Pipeline'`: assert 200 and that a WAV blob id comes back (multipart header, response header, or JSON field).
  11. `POST /intent/xaudio/PlaySoundBlob` with `X-Channel-Control: SYN` + `X-Attached-Blob-Id`: assert 200, response JSON `status === 200` and `OutputId` containing `speakers` (XAudioPlayResponseV0 from the mock audio player).
- Pass prints `ALL E2E SYSTEM INTEGRATION TESTS PASSED GREEN!`; exit 0/1.

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path`, `fs`.
- Used by: `tests/run_all_tests.sh` (step 6). Spawns/uses: `cool-service-lighter/index.js`, `cool-clips.js`, `tests/mock-tts.js`, `final-copy-pro.js`.
- Notes on `fs` import: imported but not referenced in the visible flow.

## Notes
- Port from `PORT`/`XINTENT_PORT`, default 12355 (matches `run_all_tests.sh`).
- Run with `bun tests/test-e2e-pipeline.js` (or `node`) from the repo root; kills anything on `$PORT/tcp` at start (`fuser` required).
- Runs fine under the shared Xvfb of `run_all_tests.sh` (it will spawn its own Xvfb only if no `DISPLAY`/`USE_XVFB`).
- Cleanup SIGKILLs the lighter, clips, TTS, and Xvfb children (no graceful phase).
