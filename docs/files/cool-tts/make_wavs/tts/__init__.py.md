# cool-tts/make_wavs/tts/__init__.py

## Purpose
Backend registry for the TTS engines. Imports the three concrete engine classes and exposes them in a name-keyed dictionary.

## Role in the architecture
The pluggability seam of the cool-tts service. `make_wavs/make_wavs.py` selects an engine with `TTS_REGISTRY[conf.tts]`, so the `--tts` CLI flag (default `piper`) determines which backend renders speech. This is what lets the same `ui.TextToSpeech` intent be answered by Piper, Kokoro, or Qwen3 without touching the driver.

## Key exports / API
- `TTS_REGISTRY` — dict mapping backend name → engine class:
  - `'kokoro'` → `KokoroTTS` (from `.tts_kokoro`)
  - `'qwen3'` → `Qwen3TTS` (from `.tts_qwen3`)
  - `'piper'` → `PiperTTS` (from `.tts_piper`)

## Dependencies
- Imports: `.tts_kokoro` (`KokoroTTS`), `.tts_qwen3` (`Qwen3TTS`), `.tts_piper` (`PiperTTS`).
- Used by: `make_wavs/make_wavs.py` (`from .tts import TTS_REGISTRY`).

## Notes
- Importing this package triggers the three backend modules at module import time; the heavy third-party libs (`onnxruntime`/`kokoro_onnx`, `torch`/`qwen_tts`, `piper`) are imported lazily *inside* each engine's `__init__`, so merely building the registry does not load any model.
