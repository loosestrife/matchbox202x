# cool-tts — Python text-to-speech XINTENT service

## Overview
cool-tts is a Python text-to-speech service registered as a matchbox202x XINTENT app (id `cool-tts`). It serves the `ui.TextToSpeech` intent over the XINTENT bus (NNJSON frames on stdin/stdout plus X11 ClientMessage IPC) and renders the requested text into a mono 16-bit WAV via one of four pluggable backends — Piper (default), Kokoro, Qwen3, or Reverb-TTS (optional). The Reverb-TTS backend supports preset voices, saved voice files, and zero-shot voice cloning from a reference audio clip, and ships a ROCm RDNA2 env workaround (`HSA_OVERRIDE_GFX_VERSION=10.3.0`) for consumer APU/GPU chips. The finished audio is shipped back as an XBlob (`audio/wav`) referenced by id in a `ui.TextToSpeechResponse` event, never inline. It is the default TTS engine behind cool-ebooks' TTS pipeline and other `ui.TextToSpeech` consumers, and is addressable cross-machine as e.g. `user-desktop:cool-tts` once `matchbox-service-lighter` advertises it.

## Key files
- `cool-tts/matchbox.toml` — matchbox202x app manifest: app metadata, `[build].exec = "uv sync"`, and the `ui.TextToSpeech` intent (invocation `pipe`, exec `uv run python -m make_wavs --intent-server`).
- `cool-tts/pyproject.toml` — uv/PEP-621 project file: name `cool-tts`; active deps include `piper-tts` (the default Piper backend); `reverb-tts`, the ROCm torch family (routed to the `pytorch-rocm` wheel index when enabled), the `requires-python ==3.12.*` pin, and the `[[tool.uv.index]]`/`[tool.uv.sources]`/`[tool.uv]` blocks are commented out (optional/disabled); kokoro/qwen3 deps are also commented out.
- `cool-tts/uv.lock` — lockfile recording the resolved uv environment produced by `uv sync`.
- `cool-tts/xintent.py` — re-export shim: puts `x11-promises` on `sys.path` and re-exports `XIntentServer` / `XIntentXlibClient`.
- `cool-tts/main.py` — standalone/debug entry point: registers a `ui.TextToSpeech` handler that returns a simulated 2s-silence WAV (not the wired-in service).
- `cool-tts/cool-tts.py` — early standalone prototype speaking raw X11 window-property XINTENT (historical; not exec'd).
- `cool-tts/tests/test_tts.py` — the only unit tests; exercise `Logger` and `ReverbTTS` (fake `reverb_tts` module) — what CI's `test-python-services` job runs.
- `cool-tts/make_wavs/__init__.py` — empty package marker making `make_wavs` importable and `python -m make_wavs` resolvable.
- `cool-tts/make_wavs/__main__.py` — `python -m make_wavs` shim; the actual launch target that calls `make_wavs.make_wavs.main()`.
- `cool-tts/make_wavs/conf.py` — argparse CLI/config namespace (`--tts` (default `piper`), `--voice`, `--language`, `--variant` (default `int8`), `--ref-audio`, `--ref-text`, `--speed`, `--intent-server`, ...); exposes the module-level `conf` object.
- `cool-tts/make_wavs/logger.py` — minimal stderr `Logger` (leveled, module-tagged) + `logger` singleton; writes to stderr to keep the stdout NNJSON stream clean.
- `cool-tts/make_wavs/make_wavs.py` — core pipeline: picks the engine, runs file mode or `--intent-server` mode, renders the WAV, ships it as an XBlob, replies `ui.TextToSpeechResponse`.
- `cool-tts/make_wavs/tts/__init__.py` — `TTS_REGISTRY` mapping `kokoro`/`qwen3`/`piper`/`reverb` → engine classes (the pluggability seam).
- `cool-tts/make_wavs/tts/tts_reverb.py` — Reverb-TTS backend (optional; deps commented out in `pyproject.toml`); wraps the `reverb_tts` package (HF model `software-mansion/Reverb-TTS`), voice resolution via zero-shot clone / saved voice file / preset, auto `HSA_OVERRIDE_GFX_VERSION=10.3.0` workaround for ROCm RDNA2.
- `cool-tts/make_wavs/tts/tts_piper.py` — Piper backend; loads `en_US-libritts-high.onnx`, auto-downloading it from Hugging Face on first use.
- `cool-tts/make_wavs/tts/tts_kokoro.py` — Kokoro backend on `kokoro_onnx` + `onnxruntime`.
- `cool-tts/make_wavs/tts/tts_qwen3.py` — Qwen3 neural backend on `qwen_tts` + PyTorch.

## Architecture / how it works
1. The matchbox202x service launcher reads `matchbox.toml`, runs `[build].exec = "uv sync"`, and for each `ui.TextToSpeech` request execs `uv run python -m make_wavs --intent-server` (invocation `pipe`).
2. `python -m make_wavs` → `make_wavs/__main__.py` → `make_wavs.py::main()`, which builds `engine = TTS_REGISTRY[conf.tts]` (default `piper`).
3. Because `--intent-server` is set, `main()` calls `intent_server()`, which starts an `XIntentServer(app_id="cool-tts")` (via the `xintent.py` shim → `x11-promises`) and registers the `ui.TextToSpeech` handler.
4. On a frame, the handler reads `text` from the payload, calls `engine.generate_samples(text)` → `(samples, rate)`, and writes a temp mono 16-bit WAV `tts_<epoch_ms>.wav`.
5. If the server has an X11 client, it calls `server.x11_client.blob_create(...)` to make an XBlob (`audio/wav`) for the WAV, gets back a `blob_id` (0 on failure), then unlinks the temp file.
6. It replies `{"event": "ui.TextToSpeechResponse", "status": "ok", "disposition": "final", "controlWord": 2, "data_blob": blob_id}` — audio travels as a blob id natted at bridges, never inline.

Each backend implements `generate_samples` (Kokoro also exposes a `get_sample_generator` streaming variant): Reverb-TTS (optional) loads the HF model `software-mansion/Reverb-TTS` via `reverb_tts.TTS.from_pretrained` (variant `int8`) and resolves the voice as a zero-shot clone (reference audio + transcript), a saved voice file, or a preset; Kokoro builds an `onnxruntime` session over `kokoro-v1.0.onnx`/`voices-v1.0.bin` in the CWD; Qwen3 uses `qwen_tts.Qwen3TTSModel` + PyTorch. Engine selection is purely the `TTS_REGISTRY[conf.tts]` seam, and the heavy third-party libs are lazy-imported inside each engine's `__init__`, so building the registry loads no model. Reverb-TTS additionally runs its ROCm RDNA2 workaround (setting `HSA_OVERRIDE_GFX_VERSION=10.3.0` on gfx103x chips) before torch is imported.

## Run / build / test
- Prereqs: `uv` (matchbox.toml declares a `nix:uv` dependency); the Python `==3.12.*` pin in `pyproject.toml` is currently commented out.
- Build: `uv sync` from `cool-tts/` (this is `[build].exec`).
- Serve the intent (as the launcher does): `uv run python -m make_wavs --intent-server` — serves `ui.TextToSpeech` over NNJSON stdin/stdout + X11 IPC; with no `DISPLAY` it falls back to pure pipe mode.
- Standalone file mode: `uv run python -m make_wavs <infile> -o <outfile.wav> [--tts reverb|kokoro|qwen3|piper] [--voice ...] [--language ...] [--variant ...] [--ref-audio ... --ref-text ...] [--speed ...]`.
- Model download: Reverb fetches the `software-mansion/Reverb-TTS` HF model via `TTS.from_pretrained` on first load (needs outbound HTTPS + HF cache); Piper fetches `en_US-libritts-high.onnx` + `.onnx.json` from `huggingface.co/rhasspy/piper-voices/...` into `cool-tts/` on first run (needs outbound HTTPS + write access); Kokoro needs `kokoro-v1.0.onnx`/`voices-v1.0.bin` present in the CWD; Qwen3 needs a Hugging Face Qwen3-TTS model.
- Test: `python3 -m unittest discover -s cool-tts/tests` (what CI runs; covers `Logger` and `ReverbTTS` against a fake `reverb_tts` module).
- No own port: cool-tts is a pipe process; the `localhost:12345/intent/...` HTTP endpoint in the README is the session bridge routing intents to the app, not cool-tts.

## Dependencies
- Depends on: `x11-promises` (Python `XIntentServer`/`XIntentXlibClient` in `x11-promises/xintent.py`, re-exported by the local `xintent.py` shim); external `soundfile`, `numpy`, `piper-tts`, `python-xlib` (all active), `reverb-tts` plus the torch family `torch`/`torchvision`/`torchaudio`/`triton`/`triton-rocm` (optional reverb backend; commented out, torch family would come from the `pytorch-rocm` index), `kokoro-onnx`/`onnxruntime` (kokoro) and `qwen-tts` (qwen3) also commented out, plus `chonkie` (optional, `main.py` chunking); `uv` for the environment.
- Depended on by: the matchbox202x service launcher / `matchbox-service-lighter` (reads `matchbox.toml`, execs the intent); `ui.TextToSpeech` consumers — cool-ebooks (default TTS engine for its audiobook pipeline) and the Flammenwerfer Android bridge TTS intents, addressable as e.g. `user-desktop:cool-tts`.

## Notes
- Model artifacts (data, not source): `cool-tts/en_US-libritts-high.onnx` and `cool-tts/en_US-libritts-high.onnx.json` — the Piper model, currently symlinks to `/home/user/pdf-to-audiobook/`.
- Piper is installed by default (`piper-tts` is active); Reverb-TTS (plus the ROCm torch family) is optional — its deps are commented out in `pyproject.toml`; `--tts reverb`/`kokoro`/`qwen3` require their commented-out deps to be installed.
- `main.py` imports `chonkie` at top level (not in pyproject) → `python main.py` fails at import unless chonkie is installed; it returns silence (demo only).
- `cool-tts.py` is historical and buggy (references an unimported `Xevent`); Piper ignores the `--voice` flag (voice is fixed to `en_US-libritts-high`).
- `pyproject.toml` is a clean PEP-621/uv file (name `cool-tts`, `description = "TTS for X"`); the earlier `pdf-to-audiobook` leftovers — the `pdf-to-audiobook` script entry and taskipy task aliases — are gone, and there are no `[project.scripts]` at all.
- `conf.py` runs `parse_args()` at import time; the `requires-python` pin (`==3.12.*`) and the Linux-only `[tool.uv]` environment marker are currently commented out.
- Env: `DISPLAY` (X11 client window), optional `MIOPEN_FIND_MODE=2` on ROCm RDNA4; on ROCm RDNA2 (`gfx103x`) Reverb-TTS auto-sets `HSA_OVERRIDE_GFX_VERSION=10.3.0` before importing torch unless the user already set it.
