# cool-tts/matchbox.toml

## Purpose
The matchbox202x app/service manifest for cool-tts. Declares the app metadata, its build recipe, and the intents it serves, so the session bus and service launcher know how to run it.

## Role in the architecture
This is the contract that makes cool-tts a first-class XINTENT service. The `XIntentServer` in `x11-promises/xintent.py` discovers this file (`_find_matchbox_toml`) and registers it on the X11 client window as the `MATCHBOX_TOML` property, so the router/daemon can discover `ui.TextToSpeech` and know how to launch the handler. The `invocation = "pipe"` means intents are streamed to the process as NNJSON over stdin/stdout (with X11 ClientMessage IPC alongside), matching what `make_wavs/make_wavs.py::intent_server()` speaks.

## Key exports / API
Every key entry:
- `[app]`
  - `id = "cool-tts"`
  - `version = "0.1.0"`
  - `name = "Cool TTS Service"`
  - `favicon_ico = "💬"`
- `[dependencies]`
  - `"nix:uv" = "*"`
- `[build]`
  - `exec = "uv sync"`
  - `execDir = "."`
  - `env = {}`
  - `args = []`
- `[intents."ui.TextToSpeech"]`
  - `invocation = "pipe"`
  - `execDir = "."`
  - `exec = "uv run python -m make_wavs --intent-server"`
  - `env = {}`
  - `args = []`

## Dependencies
- Imports: n/a (TOML config, not code).
- Used by: `x11-promises/xintent.py` (`XIntentServer._find_matchbox_toml` / `register_matchbox_toml`); consumed by the matchbox202x service launcher / package system (which runs `[build].exec` and the intent `exec`).

## Notes
- Header comment: unlike other cool-apps, cool-tts is intended to be a full-featured TTS service.
- The only declared intent is `ui.TextToSpeech`; the handler replies with the `ui.TextToSpeechResponse` event (see `make_wavs/make_wavs.py`).
- `execDir = "."` + `uv run` assumes a synced uv environment in this directory (`pyproject.toml` + `uv.lock`), produced by `[build].exec = "uv sync"`.
- README example routes `POST /intent/ui/TextToSpeech?app=user-desktop:cool-tts` to this service.
