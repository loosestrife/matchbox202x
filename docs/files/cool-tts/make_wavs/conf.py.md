# cool-tts/make_wavs/conf.py

## Purpose
CLI argument parser and configuration namespace for the `make_wavs` tool. Defines every command-line option for the TTS pipeline and exposes the parsed result as the module-level `conf` object consumed by the rest of the package.

## Role in the architecture
Configuration layer for the cool-tts Python service. It is imported by the pipeline driver (`make_wavs/make_wavs.py`) and by the Kokoro, Qwen3, and Reverb backends (which read `conf.voice` / `conf.speed` / `conf.variant` / `conf.language` / `conf.ref_audio` / `conf.ref_text`), so one flag set drives both the standalone file-in/file-out CLI and the XINTENT intent-server mode. The `--intent-server` flag is what `matchbox.toml`'s `ui.TextToSpeech` exec line passes in to flip `make_wavs` into service mode (NNJSON over stdin/stdout + X11 IPC) instead of file mode.

## Key exports / API
- `conf` — the `parser.parse_args()` result (namespace).
- Arguments:
  - `infile` (positional, optional) — input text file.
  - `-o` / `--outfile` — output WAV path.
  - `--tts` — backend choice, `["kokoro", "qwen3", "piper", "reverb"]`, default `"piper"`.
  - `--voice` — voice model/preset (or saved `.npz`/`.json` voice path for reverb), default `None`.
  - `--language` — language code for TTS backends that support it (e.g. `en`, `de`, `fr`, `es`, `it`, `pl`, `pt`), default `None`.
  - `--variant` — model weight variant (e.g. `fp32`, `fp16`, `int8`, `int4` for reverb), default `"int8"`.
  - `--ref-audio` — reference audio path for zero-shot voice cloning (reverb), default `None`.
  - `--ref-text` — exact transcript of `--ref-audio` for zero-shot voice cloning (reverb), default `None`.
  - `--rate` — sampling rate in Hz, default `24000`.
  - `--speed` — speed multiplier, default `1`.
  - `--chunker` — chunker to use, default `"chonkie"`.
  - `--math` — flag: math needs smaller chunks.
  - `--intent-server` — flag: run as matchbox202x intent server.
- Validation: unless `--intent-server` is set, both `infile` and `-o/--outfile` are required (parser error if missing).

## Dependencies
- Imports: `argparse` (stdlib). TODO comments for env vars/.env support and auto-generating `--tts` choices.
- Used by: `make_wavs/make_wavs.py` (`from .conf import conf`), `make_wavs/tts/tts_kokoro.py` (`from ..conf import conf`), `make_wavs/tts/tts_qwen3.py` (`from ..conf import conf`), `make_wavs/tts/tts_reverb.py` (lazy `_get_conf()` inside `ReverbTTS.__init__`).

## Notes
- The `--tts` default is `"piper"`; `"reverb"` remains a valid choice but is an optional backend (its `reverb-tts` + torch-family deps are commented out in `pyproject.toml`, so `--tts reverb` needs them installed separately).
- `parser.parse_args()` runs at import time (module-level side effect), so importing `conf` consumes CLI arguments; the package is designed to be driven as a script (`python -m make_wavs`), not imported casually.
- `--rate` sets a default sample rate, but the actual WAV is written at the rate the engine returns from `generate_samples`.
- `--ref-audio`/`--ref-text` only mean anything to the reverb backend; the others ignore them.
- TODO (in-file): allow env vars and `.env` files; generate the `--tts` choice list from keys.
