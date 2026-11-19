# x11-promises/xintent_xlib.py

## Purpose
Python `XIntentXlibClient`, a python-xlib-native port of `xintent.js`. Connects to the router over X11 IPC, creates client/sub windows, registers `matchbox.toml`, creates/writes/reads/unlinks XBlobs over local UNIX socket (HTTP fallback), and sends/receives xintents and xevents as X11 `ClientMessage` events.

## Role in the architecture
The Python counterpart of the JS `xintent.js` library. Used by `xintent.py` (`XIntentServer` creates one per service instance and re-exports it), `xdg-portal-bridge/xintent-portal-daemon.py`, `cool-transcoder/cool_transcoder.py`, `cool-tts/xintent.py`, and `cool-tts/tests/test_tts.py`. Together with `xintent_protocol.py` it implements the full XIntent protocol on the Python side.

## Key exports / API
- Class `XIntentXlibClient(app_id="cool-tts", display_name=None)`:
  - Constructor: wraps `X11PromisesClient` (from `x11_promises.py`), sets `PropertyChangeMask` on root, interns `PROTOCOL_ATOMS`, runs `connect_to_router()`, and creates the app's client window (tracked in `sub_windows`).
  - `create_sub_window(app_id, manifest=None)` — IPC sub-window on the shared X11 connection; optional `MATCHBOX_TOML` registration on it.
  - Router: `connect_to_router()` (selection owner of `XCHANNEL` then `XINTENT`, validated by `_protocol.is_valid_router_window`), `wait_for_router(timeout_sec=5.0)` (50 ms poll with `process_events_once`), `get_router_win_id()` (re-validates, 2 s wait).
  - `register_matchbox_toml(toml_content, win_id=None)` — sets `MATCHBOX_TOML` string property on the client or sub window.
  - Blob data plane: `blob_create(blob_data, timeout_sec=5.0)` (UNIX-socket `PUT /blobs` first, else HTTP on `XINTENT_PORT`/`PORT`/12345), `blob_write(blob_id, blob_data)` (socket PUT only), `blob_read(blob_id, win_id=None, receive_fd=False, accept_readable_stream=False, accept_buffered_readable_stream=False)` — socket-only (no HTTP GET fallback; raises `RuntimeError` when not found), post-processed by `_blob_http.post_process_blob_read_data`.
  - `get_xblob_socket_path(host_win_id=0)` via `_protocol.resolve_xblob_socket_path`; `build_user_agent(win_id=None)` → `host:DISPLAY/0xwin (app=app_id)`; `_coerce_blob_id` handles hex/int/`null` strings.
  - Blob control plane (all `send_client_message` to the router): `blob_transfer`, `blob_grant`, `blob_unlink`, `blob_announce_host`, `blob_drop_host` (`XBLOB_*_V0` atoms).
  - Intent/event sending: `send_intent(target_win_id, payload, tx_id=0, channel=0, control_word=None, data_blob=0, sender_win_id=None)` and `send_event(...)` (same shape, `XINTENT_EVENT_V0` atom), both via `_send_xi_v0`: creates the payload blob, `blob_transfer`s it (and `data_blob`) to the target when `target != src`, resolves the control word with `_protocol.resolve_ctrl_word` (tx_or_channel = `channel or tx_id`), sends `[src_win, tx_or_channel, ctrl_word, payload_blob, data_blob]` as a ClientMessage, and returns the payload blob id.
  - Receiving: `register_handler(intent_name, handler, win_id=None)` / `on_intent(intent_name, win_id=None)` decorator — stores into both `window_handlers[(win, intent)]` and `handlers[intent]`.
  - `process_events_once()` — drains `disp.pending_events()`; root `PropertyNotify` for `XINTENT` re-resolves the router; `ClientMessage` events go to `_handle_client_message`.
  - `_handle_client_message(event)` — resolves the message atom name; `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0` → `_protocol.handle_intent_client_message` (payload-blob read + handler dispatch); `XBLOB_STREAM_CLOSED_V0` → handler with `{event, sender, blob, host, size (64-bit from words 4/3), target_win}`; anything else is logged to stderr as unhandled.
  - `run()` — infinite 10 ms poll loop of `process_events_once`.
- Re-exports: `SYN`, `FIN`, `SYN_FIN` (from `xintent_protocol`), `HAS_XLIB`, `_extract_event_data`, `format_xblob_at_rest`, `parse_xblob_at_rest`, `_http_put_blobs_unix_socket`, `_http_put_blobs_http`, `_http_get_blob_unix_socket`.

## Dependencies
- Imports: stdlib (`logging`, `os`, `socket`, `sys`, `time`); `x11_promises` (`X11PromisesClient`, `HAS_XLIB`); `xintent_at_rest`; `xintent_blob_http`; `xintent_protocol`; conditionally `Xlib` (`X`, `Xatom`) when `HAS_XLIB`.
- Used by: `xintent.py` (re-export + `XIntentServer`), `xdg-portal-bridge/xintent-portal-daemon.py`, `cool-transcoder/cool_transcoder.py`, `cool-tts/xintent.py`, `cool-tts/tests/test_tts.py`.

## Notes
- Unlike JS `XBlobRead`, Python `blob_read` has no HTTP-port GET fallback — it requires the local UNIX socket (or env path) and raises `RuntimeError` otherwise.
- `blob_write` is also socket-only (no HTTP fallback), matching the Python-side design of `xintent_blob_http.py`.
- Stderr diagnostics keep the `[libxintent.py]` prefix to mirror the historical C library's log lines.
- `XINTENT_INTENT_V0` and `XINTENT_EVENT_V0` share the same dispatch path; the atom name is preserved in logs and handler frames.
