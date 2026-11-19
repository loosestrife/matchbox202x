# dlna-bridge/xintent_bridge.py

## Purpose
XIntent/XBlob plumbing module for the dlna-bridge: X11 client management (main + per-device sub-windows), XBlob→fd resolution, and the X11-IPC client call for `media.Transcode` toward cool-transcoder.

## Role in the architecture
The XINTENT-side half of the bridge. It owns the shared `XIntentXlibClient` (app id `dlna-bridge`) and creates a proxy X11 window per discovered DLNA renderer so each renderer receives `fs.SendTo`/`media.Play` intents addressed by its `app_id`. It also implements `request_media_transcode_x11`, the future-based call `dlna_media_manager` uses to get a transcoded stream fd over X11 IPC instead of HTTP.

## Key exports / API
- `X11DeviceManager` class — `__init__(display_name)`, `start_event_loop(main_loop=None)` (10ms `process_events_once()` poll task), `attach_device_x11_window(dev, callback)` (creates a sub-window via `create_sub_window(dev.app_id, manifest=dev.build_manifest())` and registers `fs.SendTo` + `media.Play` handlers), `detach_device_x11_window(dev)`
- `ensure_readable_fd(raw_blob) -> (fd, mime_type, file_name)`
- `is_readable_stream_blob(raw_blob)`, `is_buffered_readable_stream_blob(raw_blob)`
- `request_media_transcode_x11(x11_client, input_target, target_accept, title="Transcoded Stream", sender_win_id=None) -> (target, mime_type[, is_live]) | None`
- Internal: `_unwrap_blob_dict`, `_try_open_fd_rights`, `_decode_blob_bytes`, `_prepare_transcode_x11_input`, `_resolve_transcode_x11_response`
- Module flag: `HAS_XINTENT_XLIB`

## Dependencies
- Imports: stdlib (`asyncio`, `base64`, `logging`, `os`, `random`, `tempfile`, `urllib.parse`, `typing`); `xintent_xlib.XIntentXlibClient` from `../x11-promises` (prepended to `sys.path`).
- Used by: `dlna_xintent_bridge.py` (`X11DeviceManager`, `ensure_readable_fd`, `is_readable_stream_blob`); `dlna_media_manager.py` (lazy `from xintent_bridge import request_media_transcode_x11` inside `_transcode_for_device`); tests `tests/test_readablestream_blob_promotion.py` and `tests/test_transcode_pipeline.py` (import `ensure_readable_fd`, `is_readable_stream_blob`).

## Notes
- This module's `_try_open_fd_rights` dups the received fd and closes the original (the cool-transcoder copy in `transcoder_helpers.py` does not close it) — don't reuse the original fd after calling here.
- `request_media_transcode_x11`: random channel id in [100000, 999999], `control_word=1` (SYN), registers a one-shot `media.TranscodeResponseV0` handler, awaits with a 15s timeout; input may be an existing XBlob id (`>= 0x100`), an fd (wrapped in a new blob via `blob_create`), a path (opened `O_RDWR` then `blob_create`), or an http(s) URL (passed through as `url`).
- The response resolver reads the response dataBlob with `accept_readable_stream=True` and unlinks it before returning the fd; `is_live` comes from the blob's `xblobType`.
- `X11DeviceManager` is a no-op when `$DISPLAY` is unset or `xintent_xlib` fails to import — the daemon still works in pure-HTTP/mock mode.
- `ensure_readable_fd` duplicates (in parallel with) the same-named helper in `cool-transcoder/transcoder_helpers.py`; the two implementations differ in fd handling as noted above.
