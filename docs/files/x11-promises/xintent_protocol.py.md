# x11-promises/xintent_protocol.py

## Purpose
Python helper module for the XIntent wire protocol. Extracts the five uint32 data words from python-xlib `ClientMessage` events, validates router windows, resolves the XBLOB socket path, and drives intent dispatch (payload-blob read, handler lookup, response send) on the Python client side.

## Role in the architecture
The Python counterpart of what `xintent-frames.js`/`xintent.js` do in JS, used only by `xintent_xlib.py` (`XIntentXlibClient`). It is the "server-side of the client": when a `ClientMessage` intent lands on a Python app window, this module turns it into a handler call and sends the response event back through the router.

## Key exports / API
- Constants: `SYN = 1`, `FIN = 2`, `SYN_FIN = 3`; `PROTOCOL_ATOMS` list (XCHANNEL/XINTENT intent atoms, all `XBLOB_*_V0`, `XAUDIO_*_V0`, `MATCHBOX_TOML`, `AGGREGATE_TOML`, `SERVICE_MANIFEST_TOML`, `SESSION_SPEAKERS`, `_NET_WM_PID`, `CARDINAL`, `STRING`, `WM_NAME`, `WM_CLASS`, `message/http`); module logger named `xintent_xlib`.
- Data extraction: `_extract_event_data(event)` → list of 5 uint32 words from `event.data32` (or unpacked `event.data` bytes via `<5I`), else `[]`; helpers `_unpack_bytes_or_seq`, `_extract_from_data_obj`.
- Router validation: `is_valid_router_window(client, win_id, wm_name_atom)` — true when the window's `WM_NAME` string is `XCHANNEL_BUSMASTER` or `XINTENT_ROUTER`.
- Blob transport resolution: `resolve_xblob_socket_path(client, host_win_id=0)` — tries `XBLOB_SOCKET_PATH` property on the given host window, then on the selection owner of `XBLOB_HOST_<hostname>` (hostname = `os.environ.get("XBLOB_HOSTNAME") or socket.gethostname()`) / `XBLOB_X_SERVER_LOCAL_BLOB_HOST` / `XBLOB_HOST`, then `os.environ["XBLOB_SOCKET_PATH"]`, then `client._cached_xblob_socket_path`; caches hits on `client._cached_xblob_socket_path`; requires `os.path.exists`.
- Control word: `resolve_ctrl_word(control_word, tx_or_channel, payload)` — explicit word wins; else `2` (FIN) when `payload["disposition"]` is `final`/`error`, else `1` (SYN).
- Payload handling: `read_and_unlink_payload_blob(client, payload_blob)` — `client.blob_read`, then `client.blob_unlink`, returning `raw_payload["data"]` when the payload is a dict with `data`.
- Dispatch: `handle_intent_client_message(client, atom_name, target_win_id, win_hex, event)` — parses `data32` as `sender_win, channel, control_word, payload_blob, data_blob`, reads+unlinks the payload blob, resolves the intent name from `payload["intent"|"event"|"action"]`, looks up `client.window_handlers[(target_win_id, intent_name)]` then `client.handlers[intent_name]`, builds the frame dict `{intent, sender, channel, payload, data_blob, target_win}` and calls `dispatch_intent_handler`; logs registered handler keys when none match.
- Response: `dispatch_intent_handler(client, handler, frame, win_hex)` and `send_handler_response(client, intent_name, channel, target_win_id, win_hex, res)` — wraps non-dict results as `{"data": res}`, extracts `data_blob` and `controlWord`/`control_word` via `_extract_response_meta`, and sends `client.send_event(router_id, res_payload, channel=..., control_word=..., data_blob=..., sender_win_id=target_win_id)`.

## Dependencies
- Imports: stdlib only — `array`, `logging`, `os`, `socket`, `struct`, `sys`, `traceback`.
- Used by: `xintent_xlib.py` only (no other importer in the repo).

## Notes
- `handle_intent_client_message` also mirrors client-message details to `sys.stderr` with a `[libxintent.py]` prefix, matching the historical C library log prefix.
- Handler resolution is window-specific first (`window_handlers` keyed by `(win_id, intent_name)`), then app-global (`handlers` keyed by intent name).
- A short `data32` array (<3 words) is treated as an invalid ClientMessage and logged to stderr.
- The per-host `XBLOB_HOST_<hostname>` selection owners are claimed by standalone `cool-blob-host` daemons (one per host, over `ssh -X`), not the service lighter; the `XBLOB_HOSTNAME` env override lets a client be told which host's blob socket to use. See `polyfills.md` (cool-blob-host / multi-hop NUMA) for protocol context.
