# cool-tts/xintent.py

## Purpose
Re-export shim that exposes the shared XIntent client library from the `cool-tts` directory. It puts the repo-root `x11-promises` package on `sys.path` and re-exports `XIntentServer` and `XIntentXlibClient` from `x11-promises/xintent.py`.

## Role in the architecture
Lets cool-tts code do a plain `from xintent import XIntentServer` without hardcoding a relative path. The real implementation lives in `x11-promises/xintent.py` (the Python twin of `x11-promises/xintent.js`), where `XIntentServer` is a dual-mode server (NNJSON stdin/stdout pipe mode **and** X11 IPC window mode) and `XIntentXlibClient` (from `x11-promises/xintent_xlib.py`) is the python-xlib client that speaks the XINTENT/XBlob/XChannel wire protocol (including `blob_create`). This is the transport that carries `ui.TextToSpeech` intents to cool-tts and returns the `ui.TextToSpeechResponse` + audio XBlob.

## Key exports / API
- `__all__ = ["XIntentServer", "XIntentXlibClient"]`
- `XIntentServer` — re-exported from `x11-promises/xintent.py`.
- `XIntentXlibClient` — re-exported from `x11-promises/xintent.py` (itself imported there from `xintent_xlib`).

## Dependencies
- Imports: stdlib (`sys`, `pathlib`); `x11-promises/xintent.py` (`XIntentServer`, `XIntentXlibClient`).
- Used by: `cool-tts/main.py` and `cool-tts/make_wavs/make_wavs.py` (`from xintent import XIntentServer`).

## Notes
- It only re-exports; no logic. If the shared library's API changes in `x11-promises`, the surface available to cool-tts is exactly what this file re-exports.
- `XIntentServer._try_register_x11_window` only binds an X11 client when `DISPLAY` is set; otherwise the server runs in pure stdin/stdout pipe mode.
