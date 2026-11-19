# x11-promises/xintent.py

## Purpose
Python client library entry point for Matchbox / XIntent services. Provides `XIntentServer`, a dual-mode service server that handles intents over both NNJSON stdin/stdout frames and native X11 `ClientMessage` events, and re-exports the native `XIntentXlibClient` (plus `SYN`/`FIN`/`SYN_FIN`) from `xintent_xlib`.

## Role in the architecture
The Python home of the "service side": a Python service (e.g. `cool-tts` via its `cool-tts/xintent.py` shim) instantiates `XIntentServer`, registers intent handlers with `@server.on_intent(...)`, and calls `run()`. In X11 mode it auto-creates an `XIntentXlibClient` app window (when `DISPLAY` is set) and registers the app's `matchbox.toml` on it. Also re-exported for `xdg-portal-bridge`'s `xintent-portal-daemon.py`, which imports `XIntentXlibClient` through this module.

## Key exports / API
- `XIntentServer(app_id="cool-tts", toml_path=None)`:
  - Constructor auto-discovers `matchbox.toml` (cwd, this file's dir, `../cool-tts/matchbox.toml`), creates the X11 client when `DISPLAY` is set (adds this file's dir to `sys.path`), and registers the TOML content on the client window (`register_matchbox_toml`).
  - `on_intent(intent_name)` decorator and `register_handler(intent_name, handler)` — both keep `self.handlers` and the X11 client's handlers in sync (`register_handler` / `on_intent` / direct `handlers` dict on the xlib client).
  - `send_event(event_name, payload=None, channel=None, disposition="final", status="ok", **extra)` — emits an NNJSON response frame (`intent`/`event`/`status`/`disposition`/`timestamp`/optional `channel`, payload dict merged or nested) to stdout, double-newline terminated.
  - `process_frame(frame)` — resolves the intent name (`frame["intent"|"action"]` or nested `payload["intent"|"action"]` via `_extract_frame_intent_name`), dispatches to the handler, and emits the result as `<intent>Response` (dict results may carry their own `disposition`/`event`/`status`); exceptions emit `<intent>Error` with `disposition=error`.
  - `run()` — main loop: `select.select` over stdin and the X11 display fd (50 ms timeout), drains `\n\n`-separated JSON frames from stdin (`_drain_complete_frames`), and pumps `x11_client.process_events_once()` each step and on X11 readability.
- Re-exports: `XIntentXlibClient`, `SYN`, `FIN`, `SYN_FIN` (imported from `xintent_xlib`, with `HAS_XLIB_CLIENT` fallback constants `1/2/3` when the import fails); `__all__ = ["XIntentServer", "XIntentXlibClient"]`.
- `__main__` block: `test-service` demo registering a `ui.TextToSpeech` handler.

## Dependencies
- Imports: stdlib — `json`, `logging`, `os`, `select`, `sys`, `time`; `xintent_xlib` (try/except import).
- Used by: `cool-tts/main.py` (via `cool-tts/xintent.py` shim), `cool-tts/tests/test_tts.py`, and `xdg-portal-bridge/xintent-portal-daemon.py` (for `XIntentXlibClient`).

## Notes
- stdin is read one character at a time (`sys.stdin.read(1)`), which is safe under `select` but slow; frames are buffered and split on `\n\n`.
- The run loop continues while stdin is open OR an X11 client exists, so a pure X11 service with closed stdin still runs.
- Module logger is named `libxintent`; stderr diagnostics keep the `[libxintent.py]` prefix to match historical C-library output.
