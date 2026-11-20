# cool-tts — Python text-to-speech XINTENT service

## Overview
cool-tts is a Python text-to-speech service registered as a matchbox202x XINTENT app (id `cool-tts`). It serves the `ui.TextToSpeech` intent over the XINTENT bus (NNJSON frames on stdin/stdout plus X11 ClientMessage IPC) and renders the requested text into a mono 16-bit WAV via one of three pluggable backends — Piper (default), Kokoro, or Qwen3. The finished audio is shipped back as an XBlob (`audio/wav`) referenced by id in a `ui.TextToSpeechResponse` event, never inline. It is the default TTS engine behind cool-ebooks' TTS pipeline and other `ui.TextToSpeech` consumers, and is addressable cross-machine as e.g. `user-desktop:cool-tts` once `matchbox-service-lighter` advertises it.

## Key files
- `cool-tts/matchbox.toml` — matchbox202x app manifest: app metadata, `[build].exec = "uv sync"`, and the `ui.TextToSpeech` intent (invocation `pipe`, exec `uv run python -m make_wavs --intent-server`).
- `cool-tts/pyproject.toml` — uv/PEP-621 project file; only the Piper backend deps are active (`soundfile`, `numpy`, `piper-tts`, `python-xlib`); kokoro/qwen3 deps are commented out.
- `cool-tts/uv.lock` — lockfile recording the resolved uv environment produced by `uv sync`.
- `cool-tts/xintent.py` — re-export shim: puts `x11-promises` on `sys.path` and re-exports `XIntentServer` / `XIntentXlibClient`.
- `cool-tts/main.py` — standalone/debug entry point: registers a `ui.TextToSpeech` handler that returns a simulated 2s-silence WAV (not the wired-in service).
- `cool-tts/cool-tts.py` — early standalone prototype speaking raw X11 window-property XINTENT (historical; not exec'd).
- `cool-tts/tests/test_tts.py` — the only unit test; exercises `Logger` (what CI's `test-python-services` job runs).
- `cool-tts/make_wavs/__init__.py` — empty package marker making `make_wavs` importable and `python -m make_wavs` resolvable.
- `cool-tts/make_wavs/__main__.py` — `python -m make_wavs` shim; the actual launch target that calls `make_wavs.make_wavs.main()`.
- `cool-tts/make_wavs/conf.py` — argparse CLI/config namespace (`--tts`, `--voice`, `--speed`, `--intent-server`, ...); exposes the module-level `conf` object.
- `cool-tts/make_wavs/logger.py` — minimal stderr `Logger` (leveled, module-tagged) + `logger` singleton; writes to stderr to keep the stdout NNJSON stream clean.
- `cool-tts/make_wavs/make_wavs.py` — core pipeline: picks the engine, runs file mode or `--intent-server` mode, renders the WAV, ships it as an XBlob, replies `ui.TextToSpeechResponse`.
- `cool-tts/make_wavs/tts/__init__.py` — `TTS_REGISTRY` mapping `kokoro`/`qwen3`/`piper` → engine classes (the pluggability seam).
- `cool-tts/make_wavs/tts/tts_piper.py` — Piper backend (default); loads `en_US-libritts-high.onnx`, auto-downloading it from Hugging Face on first use.
- `cool-tts/make_wavs/tts/tts_kokoro.py` — Kokoro backend on `kokoro_onnx` + `onnxruntime`.
- `cool-tts/make_wavs/tts/tts_qwen3.py` — Qwen3 neural backend on `qwen_tts` + PyTorch.

## Architecture / how it works
1. The matchbox202x service launcher reads `matchbox.toml`, runs `[build].exec = "uv sync"`, and for each `ui.TextToSpeech` request execs `uv run python -m make_wavs --intent-server` (invocation `pipe`).
2. `python -m make_wavs` → `make_wavs/__main__.py` → `make_wavs.py::main()`, which builds `engine = TTS_REGISTRY[conf.tts]` (default `piper`).
3. Because `--intent-server` is set, `main()` calls `intent_server()`, which starts an `XIntentServer(app_id="cool-tts")` (via the `xintent.py` shim → `x11-promises`) and registers the `ui.TextToSpeech` handler.
4. On a frame, the handler reads `text` from the payload, calls `engine.generate_samples(text)` → `(samples, rate)`, and writes a temp mono 16-bit WAV `tts_<epoch_ms>.wav`.
5. If the server has an X11 client, it calls `server.x11_client.blob_create(...)` to make an XBlob (`audio/wav`) for the WAV, gets back a `blob_id` (0 on failure), then unlinks the temp file.
6. It replies `{"event": "ui.TextToSpeechResponse", "status": "ok", "disposition": "final", "controlWord": 2, "data_blob": blob_id}` — audio travels as a blob id natted at bridges, never inline.

Each backend implements `generate_samples` / `get_sample_generator`: Piper (default) loads `en_US-libritts-high.onnx` via `PiperVoice` (auto-download from HF); Kokoro builds an `onnxruntime` session over `kokoro-v1.0.onnx`/`voices-v1.0.bin` in the CWD; Qwen3 uses `qwen_tts.Qwen3TTSModel` + PyTorch. Engine selection is purely the `TTS_REGISTRY[conf.tts]` seam, and the heavy third-party libs are lazy-imported inside each engine's `__init__`, so building the registry loads no model.

## Run / build / test
- Prereqs: `uv` and Python `>=3.11,<3.13` (matchbox.toml declares a `nix:uv` dependency).
- Build: `uv sync` from `cool-tts/` (this is `[build].exec`).
- Serve the intent (as the launcher does): `uv run python -m make_wavs --intent-server` — serves `ui.TextToSpeech` over NNJSON stdin/stdout + X11 IPC; with no `DISPLAY` it falls back to pure pipe mode.
- Standalone file mode: `uv run python -m make_wavs <infile> -o <outfile.wav> [--tts piper|kokoro|qwen3] [--voice ...] [--speed ...]`.
- Model download: Piper fetches `en_US-libritts-high.onnx` + `.onnx.json` from `huggingface.co/rhasspy/piper-voices/...` into `cool-tts/` on first run (needs outbound HTTPS + write access); Kokoro needs `kokoro-v1.0.onnx`/`voices-v1.0.bin` present in the CWD; Qwen3 needs a Hugging Face Qwen3-TTS model.
- Test: `python3 -m unittest discover -s cool-tts/tests` (what CI runs; only covers `Logger`).
- No own port: cool-tts is a pipe process; the `localhost:12345/intent/...` HTTP endpoint in the README is the session bridge routing intents to the app, not cool-tts.

## Dependencies
- Depends on: `x11-promises` (Python `XIntentServer`/`XIntentXlibClient` in `x11-promises/xintent.py`, re-exported by the local `xintent.py` shim); external `soundfile`, `numpy`, `piper-tts`, `python-xlib` (active), plus `kokoro-onnx`/`onnxruntime` (kokoro), `torch`/`qwen-tts` (qwen3), and `chonkie` (optional, `main.py` chunking); `uv` for the environment.
- Depended on by: the matchbox202x service launcher / `matchbox-service-lighter` (reads `matchbox.toml`, execs the intent); `ui.TextToSpeech` consumers — cool-ebooks (default TTS engine for its audiobook pipeline) and the Flammenwerfer Android bridge TTS intents, addressable as e.g. `user-desktop:cool-tts`.

## Notes
- Model artifacts (data, not source): `cool-tts/en_US-libritts-high.onnx` and `cool-tts/en_US-libritts-high.onnx.json` — the Piper model, currently symlinks to `/home/user/pdf-to-audiobook/`.
- Only Piper is installed by default; `--tts kokoro`/`qwen3` require their commented-out deps to be installed.
- `main.py` imports `chonkie` at top level (commented out in pyproject) → `python main.py` fails at import unless chonkie is installed; it returns silence (demo only).
- `cool-tts.py` is historical and buggy (references an unimported `Xevent`); Piper ignores the `--voice` flag (voice is fixed to `en_US-libritts-high`).
- `pyproject.toml` name/description/`pdf-to-audiobook` script are leftovers from a prior PDF→audiobook project; the `cli:main` entry point does not exist.
- `conf.py` runs `parse_args()` at import time; `requires-python` caps at `<3.13` though `__pycache__` holds cpython-313 artifacts.
- Env: `DISPLAY` (X11 client window), optional `MIOPEN_FIND_MODE=2` on ROCm RDNA4.
