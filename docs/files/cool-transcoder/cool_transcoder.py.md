# cool-transcoder/cool_transcoder.py

## Purpose
Main entry point of the cool-transcoder service: a Python XINTENT media-transcoding daemon that accepts `media.Transcode` intents, spawns dynamic FFmpeg live-transcoding pipelines, and serves the transcoded output over HTTP.

## Role in the architecture
One of the two Python services that bridge the XINTENT session bus with AV consumers. It registers an X11 client window with app id `cool-transcoder` (via `XIntentXlibClient` from `x11-promises/xintent_xlib.py`) and advertises a MATCHBOX_TOML manifest for `media.Transcode` with `Accept = "*/*"`. Its consumers are dlna-bridge (sends `media.Transcode` over X11 IPC or via the HTTP intent route), `cool-http-bridge`'s `/intent` HTTP endpoint, and Flammenwerfer (Android), whose Kotlin controllers target `cool-transcoder` as `targetApp`. Results go back as either an fd-rights XBlob (`BufferedReadableStream`) or an HTTP stream URL.

## Key exports / API
- `CoolTranscoderServer` — main class: `run()`, `handle_transcode_intent(payload)`, `handle_http_connection()`, `create_session()`, `build_manifest()`, `_resolve_input_source()`, `_create_response_blob()`, `_dispatch_progress_event()`, `_stream_ffmpeg_progress_events()`, `_dispatch_x11_response()`
- `main()` — CLI entry point
- Intents: `media.Transcode` (in) → `media.TranscodeResponseV0` (out, `control_word=2`), plus `ui.Progress` events
- HTTP route: `GET /stream/<session_id>` (chunked encoding, `Access-Control-Allow-Origin: *`); anything else 404
- CLI flags: `--port` (default 8088), `--server` (default `ws://localhost:12345/xaudio`), `--display` (default `$DISPLAY`), `--verbose`
- PEP 723 inline script deps (for `uv run`): `websockets>=12.0`, `python-xlib>=0.33`

## Dependencies
- Imports: stdlib (`argparse`, `asyncio`, `logging`, `os`, `sys`, `uuid`, `typing`); `transcoder_helpers` (`TranscodeSession`, `ensure_readable_fd`, `get_local_ip`, `probe_media_duration`, `spawn_ffmpeg_pipe_pipeline`, `spawn_ffmpeg_pipe_pipeline_with_progress`); `websockets` (imported only to fail fast with a hint); `xintent_xlib.XIntentXlibClient` from `../x11-promises` (prepended to `sys.path`). Requires `ffmpeg`/`ffprobe` binaries.
- Used by: `cool-transcoder/matchbox.toml` (`exec = "uv run cool_transcoder.py"`), `cool-transcoder/pyproject.toml` (`cool-transcoder = "cool_transcoder:main"`); tests `tests/test_transcode_pipeline.py`, `tests/test_readablestream_blob_promotion.py`, `tests/test_transcode_mock_flammenwerfer.js`, `tests/test_transcode_real_final_copy_pro.js`; referenced as the `media.Transcode` target by `dlna-bridge/xintent_bridge.py` and `dlna-bridge/dlna_media_manager.py`, and by Flammenwerfer Kotlin files (`XIntentDispatcher.kt`, `SendIntentController.kt`, `PlayMediaController.kt`).

## Notes
- HTTP server binds `0.0.0.0:8088` with no auth (session/LAN trust model); stream ids are random 8-hex, session registry is in-memory.
- Input resolution order: XBlob fd-rights via `blob_read(receive_fd=True)` → `/proc/self/fd/<fd>`, then inline `payload.blob.data` / `payload.url`.
- The response XBlob is a `BufferedReadableStream` pointing at `/proc/<pid>/fd/<pipe_read>` (fd-rights); each HTTP `GET /stream/...` spawns a *fresh* ffmpeg with `-re`, so HTTP clients do not read the blob pipe.
- `Prefer: return=minimal` or `streamProgress: true` switches to the progress pipeline (`-progress /proc/self/fd/N`, `out_time_us`/`out_time_ms` parsed into `ui.Progress` percentages, forced 100% on `progress=end` or EOF).
- `--server`/`self.server_ws_url` is stored but no WebSocket client is ever opened in this file (the `websockets` import is only a dependency check; `self.ws` stays `None`) — X11 IPC is the live transport.
- The X11 event loop is a 10ms-poll `process_events_once()` task; the X11 handler schedules `handle_transcode_intent` as an asyncio task.
