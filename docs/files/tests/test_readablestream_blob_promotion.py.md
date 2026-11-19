# tests/test_readablestream_blob_promotion.py

## Purpose
Python test for the XBLOB stream-type semantics from `polyfills.md`: `BufferedReadableStream` opt-in vs. wait-for-`StreamCompleted` promotion to a `Blob`, the true-pipe WHATWG `ReadableStream` (no promotion), and an end-to-end `cool-transcoder` → MPEG-TS ReadableStream → `dlna-bridge` HTTP range-seek streaming pipeline.

## Role in the architecture
It is the executable spec for the blob-host rules in `polyfills.md` §XBLOB V0: a BufferedReadableStream is "a fd that one holder has open for appending", promoted to a Blob with a `size` property when the writer closes; a ReadableStream is a pipe, not buffered from 0, and never promotes. It also drives the real transcoder + DLNA bridge in-process (importing `CoolTranscoderServer` and `DLNAMediaManager` rather than spawning them), verifying `media.Transcode` with `Prefer: return=minimal`, `ui.Progress` channel events, and DLNA contentFeatures (`DLNA.ORG_OP=00` live vs `01` seekable).

## Key exports / API
- No exports; `main()` → `asyncio.run(run_async_checks(...))`, exit 0/1.
- TEST 1 — BufferedReadableStream: create the blob from a pipe read-end (`/proc/<pid>/fd/<fd>`, fd-rights); write chunk 1; **Receiver A** `blob_read(receive_fd=True, accept_buffered_readable_stream=True)` must return in <0.3 s with an open fd (live stream); schedule chunk 2 + close at +400 ms; **Receiver B** `blob_read(receive_fd=False, accept_buffered_readable_stream=False)` must block ≥0.3 s, then return a `Blob` with `size == len(chunk1+chunk2)` and exact data; Receiver A's fd must have grown to the full size (storage-backed fd).
- TEST 1b — WHATWG ReadableStream as pipe: second `blob_read` after partial consumption yields only the unconsumed chunk (proves unbuffered-from-0 pipe semantics, no promotion).
- TEST 2 — E2E transcode → DLNA:
  - Generate a 2 s XviD/MP3 AVI with `ffmpeg` (`testsrc` + `sine`); create a file blob.
  - `CoolTranscoderServer` (in-process) + `DLNAMediaManager(mock_device=True)` with a local `asyncio.start_server` for its HTTP media server; pump X11 events on a task.
  - `transcoder.handle_transcode_intent({intent: 'media.Transcode', ... Prefer: 'return=minimal'})`: assert `status ok`, mimeType `video/mpeg`, no blob id in JSON body (it rides in the `data_blob` slot), ≥1 `ui.Progress` event with final `percent == 1.0`.
  - Workflow A (live): `blob_read(accept_readable_stream=True)` → `ensure_readable_fd` → `host_readable_fd(is_live_stream=True)` → HTTP GET must be 200, `Accept-Ranges: none`, `DLNA.ORG_OP=00` in `contentFeatures.dlna.org`, >5000 bytes.
  - Workflow B (promoted Blob): `blob_read(accept_readable_stream=False)` → `is_readable_stream_blob` false → range GET `bytes=0-4095` must be **206**, `Accept-Ranges: bytes`, `DLNA.ORG_OP=01`, exactly 4096 bytes.

## Dependencies
- Imports (stdlib): `asyncio`, `os`, `shutil`, `socket`, `subprocess`, `sys`, `tempfile`, `time`, `urllib.request`, `stat` (inline).
- Imports (repo, via `sys.path` inserts of `x11-promises/`, `cool-transcoder/`, `dlna-bridge/`): `xintent_xlib.XIntentXlibClient`, `dlna_media_manager.{DLNAMediaManager, probe_media_codecs}`, `cool_transcoder.CoolTranscoderServer`, and inside TEST 2 `xintent_bridge.{ensure_readable_fd, is_readable_stream_blob}`.
- Used by: not invoked by `tests/run_all_tests.sh` or CI — standalone.

## Notes
- Re-execs itself under `xvfb-run -a uv run --with websockets --with python-xlib python3` (unless `XVFB_RUNNING` set), so it needs `uv`, `xvfb-run`, and network access for `uv --with`.
- Port: random free port per run (bound socket probe); `XBLOB_SOCKET_PATH=/tmp/xblob-test-<pid>.sock`; `DISPLAY` defaults to `:99` inside Xvfb.
- Requires `ffmpeg` on PATH (generates the AVI).
- Spawns `cool-service-lighter/index.js` with a 2.5 s settle; cleanup terminates it and unlinks the socket.
- Timing-sensitive assertions (<0.3 s opt-in, ≥0.3 s promotion wait) — may be flaky on heavily loaded hosts.
