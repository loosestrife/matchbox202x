# cool-tts/make_wavs/conf.py

## Purpose
CLI argument parser and configuration namespace for the `make_wavs` tool. Defines every command-line option for the TTS pipeline and exposes the parsed result as the module-level `conf` object consumed by the rest of the package.

## Role in the architecture
Configuration layer for the cool-tts Python service. It is imported by the pipeline driver (`make_wavs/make_wavs.py`) and by the Kokoro and Qwen3 backends (which read `conf.voice` / `conf.speed`), so one flag set drives both the standalone file-in/file-out CLI and the XINTENT intent-server mode. The `--intent-server` flag is what `matchbox.toml`'s `ui.TextToSpeech` exec line passes in to flip `make_wavs` into service mode (NNJSON over stdin/stdout + X11 IPC) instead of file mode.

## Key exports / API
- `conf` — the `parser.parse_args()` result (namespace).
- Arguments:
  - `infile` (positional, optional) — input text file.
  - `-o` / `--outfile` — output WAV path.
  - `--tts` — backend choice, `["kokoro", "qwen3", "piper"]`, default `"piper"`.
  - `--voice` — voice model/preset, default `"af_nova"`.
  - `--rate` — sampling rate in Hz, default `24000`.
  - `--speed` — speed multiplier, default `1`.
  - `--chunker` — chunker to use, default `"chonkie"`.
  - `--math` — flag: math needs smaller chunks.
  - `--intent-server` — flag: run as matchbox202x intent server.
- Validation: unless `--intent-server` is set, both `infile` and `-o/--outfile` are required (parser error if missing).

## Dependencies
- Imports: `argparse` (stdlib). TODO comments for env vars/.env support and auto-generating `--tts` choices.
- Used by: `make_wavs/make_wavs.py` (`from .conf import conf`), `make_wavs/tts/tts_kokoro.py` (`from ..conf import conf`), `make_wavs/tts/tts_qwen3.py` (`from ..conf import conf`).

## Notes
- `parser.parse_args()` runs at import time (module-level side effect), so importing `conf` consumes CLI arguments; the package is designed to be driven as a script (`python -m make_wavs`), not imported casually.
- `--rate` sets a default sample rate, but the actual WAV is written at the rate the engine returns from `generate_samples`.
- TODO (in-file): allow env vars and `.env` files; generate the `--tts` choice list from keys.
