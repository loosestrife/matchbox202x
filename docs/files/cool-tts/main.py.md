# cool-tts/main.py

## Purpose
Simplified standalone entry point for the cool-tts service. It registers a `ui.TextToSpeech` handler on an `XIntentServer` (app id `cool-tts`) and answers every request with a *simulated* render: 2 seconds of silence at 24 kHz written to `/tmp` via `soundfile`.

## Role in the architecture
Demonstrates the intent-handler contract of the matchbox202x service model (frame in → response dict out) without depending on any real TTS backend. It is an alternative/debug entry point, not the wired-in one: `matchbox.toml`'s `ui.TextToSpeech` intent execs `uv run python -m make_wavs --intent-server`, which goes through `make_wavs/make_wavs.py` and the real `TTS_REGISTRY` engines. This file is listed in the `modules` source-sync file but referenced nowhere else.

## Key exports / API
- `handle_text_to_speech(frame)` — extracts `payload`/`text`/`target_app` (falls back to `frame["sender"]`); returns `{"status": "error", ...}` when no text.
  - Tries `chonkie.RecursiveChunker().chunk(text)` for chunking, falling back to `[text]` on any exception.
  - Writes `/tmp/tts_<epoch_ms>.wav` (dummy zero buffer, 24000 Hz).
  - Returns `{"status": "completed", "file_name", "file_path", "target_app", "disposition": "final", "controlWord": 2}`.
- `main()` — `XIntentServer(app_id="cool-tts")`, `register_handler("ui.TextToSpeech", handle_text_to_speech)`, `server.run()`.

## Dependencies
- Imports: stdlib (`sys`, `json`, `time`, `os`); third-party `soundfile`; `chonkie` (`RecursiveChunker`); `xintent` (local `cool-tts/xintent.py` shim → `XIntentServer` from `x11-promises/xintent.py`).
- Used by: nothing. Not exec'd by `matchbox.toml`; only listed in the `modules` source-sync file.

## Notes
- `chonkie` is imported at module top level but is commented out in `pyproject.toml` (`#"chonkie[model2vec,st]>=1.7.0"`), so `python main.py` fails at import unless chonkie is installed separately; the try/except only guards the chunking call, not the import.
- No real synthesis happens here — the audio is a silent buffer, so this is plumbing/demo code, not the production TTS path.
- `controlWord: 2` is the XChannel FIN control word (final message), consistent with the `x11-promises` XChannel framing.
