# cool-tts/make_wavs/make_wavs.py

## Purpose
Core TTS pipeline module. Drives the whole flow in two modes: a standalone file mode (read `conf.infile`, write `conf.outfile` WAV) and the matchbox202x intent-server mode (`--intent-server`), where it serves `ui.TextToSpeech` over the XIntent bus and returns audio as an XBlob.

## Role in the architecture
This is the production entry point behind the `ui.TextToSpeech` intent in `cool-tts/matchbox.toml`. It ties together the config layer (`conf.py`), the pluggable engine registry (`tts/__init__.py` → piper/kokoro/qwen3), the XINTENT transport (`xintent.py` → `XIntentServer` from `x11-promises`), and the XBlob layer. In intent mode it creates an XBlob for the rendered WAV (so the audio travels as a blob id, natted by bridges per the XBlob protocol) and replies with a `ui.TextToSpeechResponse` event carrying `data_blob`.

## Key exports / API
- `main()` — instantiates `engine = TTS_REGISTRY[conf.tts]`; if `conf.intent_server` → `intent_server()`; else reads `conf.infile`, `makedirs` the output dir, writes `conf.outfile` via `generate_audio_data`.
- `intent_server()` — `XIntentServer(app_id="cool-tts")`; registers handler for `ui.TextToSpeech`:
  - reads `text` from `payload`/`frame`; returns an error dict if empty.
  - writes a temp WAV `tts_<epoch_ms>.wav` in `tempfile.gettempdir()`.
  - if `server.x11_client` exists, builds a blob payload (`type: audio/wav`, `xblobType: File`, `name`, `size`, `data: out_path`, `_dataType: file-path`, `contentEncoding: file-path`) and calls `server.x11_client.blob_create(...)` → `blob_id` (0 on failure, logged).
  - closes + `unlink`s the temp file, then returns `{"event": "ui.TextToSpeechResponse", "status": "ok", "disposition": "final", "controlWord": 2, "data_blob": blob_id}`.
  - on exception: logs with `exc_info`, returns `{"status": "error", "message", "disposition": "error"}`.
- `generate_audio_data(engine, text, output_fd)` — `engine.generate_samples(text)` → `(samples, rate)`; writes mono `PCM_16` WAV via `soundfile.SoundFile(..., closefd=False)`.
- `format_time(seconds)` — `MM:SS` / `HH:MM:SS` helper (currently unused by the handler).
- Globals: `engine`, `active_fds` (the latter is declared but unused).

## Dependencies
- Imports: stdlib (`asyncio`, `base64`, `collections.defaultdict`, `json`, `numpy`, `os`, `tempfile`, `time`, `pathlib`, `sys`); third-party `soundfile`; internal `.logger` (`logger`), `.conf` (`conf`), `.tts` (`TTS_REGISTRY`); `xintent` (`XIntentServer`).
- Path handling: prepends `<repo>/x11-promises` to `sys.path` before `from xintent import XIntentServer`.
- Used by: `make_wavs/__main__.py`.

## Notes
- `controlWord: 2` is the XChannel FIN (final) control word.
- The reply carries only the `data_blob` id, never inline audio — consistent with the rule that XBlobs must be natted at bridges and only sent as blob ids in message fields.
- The temp WAV is unlinked immediately after `blob_create`; correctness relies on the file-path blob encoding having already captured the path at `blob_create` time.
- `engine.generate_samples` is expected to return `(samples, rate)`; the WAV sample rate comes from the engine, not `conf.rate`.
