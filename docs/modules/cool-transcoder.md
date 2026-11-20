# cool-transcoder — FFmpeg media-transcoding XINTENT service

## Overview
cool-transcoder is a Python XINTENT service that live-transcodes media on demand. It registers an X11 client window (app id `cool-transcoder`) that advertises the `media.Transcode` intent, then spawns dynamic FFmpeg pipelines to transcode an incoming media blob to whatever container/codec the requester's `Accept` spec calls for. It serves the transcoded output either as an fd-rights XBlob (`BufferedReadableStream`) or as an HTTP stream, making it one of the two Python services that bridge the XINTENT session bus with AV consumers.

## Key files
- `cool-transcoder/cool_transcoder.py` — Main entry point: `CoolTranscoderServer` daemon that handles `media.Transcode` intents and serves output over HTTP.
- `cool-transcoder/transcoder_helpers.py` — Helpers that convert XBlob payloads into readable fds and select/configure FFmpeg pipeline flag sets.
- `cool-transcoder/matchbox.toml` — TOML package (TPS) manifest declaring app identity and the `media.Transcode` → `uv run cool_transcoder.py` exec.
- `cool-transcoder/pyproject.toml` — Python package metadata (Python 3.10+, `websockets`/`python-xlib` deps) and the `cool-transcoder` console-script entry point.

## Architecture / how it works
On startup the daemon registers an X11 client window via `XIntentXlibClient` from `x11-promises/xintent_xlib.py` and writes an in-memory manifest advertising `media.Transcode` with `Accept = "*/*"`. When a `media.Transcode` intent arrives (over X11 IPC, dlna-bridge, the `cool-http-bridge` `/intent` HTTP route, or Flammenwerfer), `_resolve_input_source()` turns the input into an open fd: first via XBlob fd-rights (`blob_read(receive_fd=True)` → `/proc/self/fd/<fd>`), then inline `payload.blob.data` / `payload.url`. `TranscodeSession._select_ffmpeg_pipeline(accept)` picks the container/codec flag set (MPEG-TS, fragmented MP4, WebM, MP3) and `spawn_ffmpeg_pipe_pipeline(_with_progress)` launches FFmpeg reading the input fd and writing a pipe. The response is an fd-rights `BufferedReadableStream` XBlob pointing at `/proc/<pid>/fd/<pipe_read>`; a separate HTTP route (`GET /stream/<session_id>`, chunked, CORS `*`) spawns a fresh ffmpeg with `-re` per connection. With `Prefer: return=minimal` or `streamProgress: true`, the pipeline uses `-progress /proc/self/fd/N` and parses `out_time_us`/`out_time_ms` into `ui.Progress` events.

## Run / build / test
- Run: `uv run cool_transcoder.py` (PEP 723 inline deps) from the working tree — this is what `matchbox.toml`'s `exec` line uses.
- CLI flags: `--port` (default `8088`), `--server` (default `ws://localhost:12345/xaudio`), `--display` (default `$DISPLAY`), `--verbose`.
- Prerequisites: `uv`, Python 3.10+, and the `ffmpeg`/`ffprobe` binaries on PATH.
- Test: `tests/test_transcode_pipeline.py`, `tests/test_readablestream_blob_promotion.py`, `tests/test_transcode_mock_flammenwerfer.js`, `tests/test_transcode_real_final_copy_pro.js` (see `tests/run_all_tests.sh`).

## Dependencies
- Depends on: `x11-promises/xintent_xlib.py` (`XIntentXlibClient`); external `ffmpeg`/`ffprobe` binaries; `websockets`, `python-xlib` (websockets imported only as a dependency check).
- Depended on by: `cool-service-lighter/intent-registry.js` and `cool-http-bridge/package-registry.js` (scan `matchbox.toml`), `dlna-bridge/xintent_bridge.py` + `dlna-bridge/dlna_media_manager.py` (send `media.Transcode`), and Flammenwerfer Kotlin controllers (`XIntentDispatcher.kt`, `SendIntentController.kt`, `PlayMediaController.kt`).

## Notes
- HTTP server binds `0.0.0.0:8088` with no auth (session/LAN trust model); stream ids are random 8-hex and the session registry is in-memory.
- Fragmented-MP4 flags make output streamable from byte 0; MPEG-TS fallback uses `libx264 ultrafast` + AAC.
- `websockets` is a declared dependency but no WebSocket client is opened (`self.ws` stays `None`) — X11 IPC is the live transport; the X11 event loop is a 10ms-poll `process_events_once()` task.
- App id `cool-transcoder` must stay in sync across `matchbox.toml`, `build_manifest()`, and intent senders.
