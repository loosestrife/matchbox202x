# cool-tts/make_wavs/__main__.py

## Purpose
Entry-point shim for running the package as a module: `python -m make_wavs`. Imports `main` from `make_wavs.make_wavs` and calls it.

## Role in the architecture
This is the actual launch target for the cool-tts `ui.TextToSpeech` service. `cool-tts/matchbox.toml` declares the intent with `exec = "uv run python -m make_wavs --intent-server"` (invocation `pipe`), and the `pyproject.toml` taskipy task `make_wavs` runs `python -m make_wavs`. So every intent the session router dispatches to `cool-tts` is funneled through this file into `make_wavs/make_wavs.py`.

## Key exports / API
- No exports of its own; delegates to `make_wavs.make_wavs.main()`.
- Guarded by `if __name__ == "__main__": main()`, so it only runs when invoked as `python -m make_wavs` (not on plain import).

## Dependencies
- Imports: `.make_wavs` (sibling module `make_wavs/make_wavs.py`) — `main`.
- Used by: `cool-tts/matchbox.toml` (intent exec), `cool-tts/pyproject.toml` (taskipy `make_wavs` task). Invoked by the matchbox202x service launcher / `uv run`.

## Notes
- All real behavior (CLI file mode vs `--intent-server` mode, engine selection, WAV generation) lives in `make_wavs/make_wavs.py`; this file only bridges `python -m` to it.
