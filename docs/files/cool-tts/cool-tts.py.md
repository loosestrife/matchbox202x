# cool-tts/cool-tts.py

## Purpose
Standalone X11/XINTENT prototype of the cool-tts text-to-speech service. It opens a 1x1 off-screen window, registers it on the root window's `_XINTENT_CONTROL` property, and loops on raw `python-xlib` events waiting for `ui.TextToSpeech` requests delivered as window-property ClientMessages.

## Role in the architecture
This is an early, self-contained version of the cool-tts XINTENT service, predating the `XIntentServer` architecture (`x11-promises/xintent.py` + `make_wavs/`). It speaks the low-level XINTENT wire protocol directly: the sender posts a JSON request to the `_XINTENT_REQUEST` property of the receiver window, the receiver writes a JSON reply to its `_XINTENT_RESPONSE` property and fires a `_XINTENT_RESPONSE` ClientMessage back to the sender's window id. It is not the wired-in service: `cool-tts/matchbox.toml` launches `uv run python -m make_wavs --intent-server` instead, so this file is historical/prototyping material that remains only in the `modules` source-sync list.

## Key exports / API
- No imports/exports; runs as a script.
- Interned atoms: `_XINTENT_CONTROL`, `_XINTENT_REQUEST`, `_XINTENT_RESPONSE`, `UTF8_STRING`.
- Request path: ClientMessage with `data.l[0] == ATOM_REQUEST` → read JSON from `ATOM_REQUEST` property → print text → TTS generation is a placeholder comment ("Generate TTS audio to /tmp/cool_tts_out.wav") → reply JSON `{"status": "ok", "path": "/tmp/cool_tts_out.wav"}`.
- Response path: writes `ATOM_RESPONSE` property (format 8, UTF-8) then a ClientMessage to `sender_win_id` via `d.send_event`.

## Dependencies
- Imports: `Xlib` (`X`, `display`, `Xatom`), `json` (stdlib).
- Used by: nothing at runtime; only listed in the `modules` source-sync file (line 87). Not referenced by `matchbox.toml`, `pyproject.toml`, or any test.

## Notes
- Bug: line 45 references `Xevent.ClientMessage`, but `Xevent` is never imported (only `X`, `display`, `Xatom` from `Xlib`); the reply path would raise `NameError` the moment a request arrives.
- TTS synthesis is stubbed out entirely; the response hardcodes `/tmp/cool_tts_out.wav` regardless of what was ever written.
- Uses the window-property request/response variant of XINTENT, not the NNJSON stdin/stdout pipe framing used by the current `XIntentServer` implementation.
