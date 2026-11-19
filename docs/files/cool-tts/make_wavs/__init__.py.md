# cool-tts/make_wavs/__init__.py

## Purpose
Package marker for the `make_wavs` package. The file is empty (no code, no exports).

## Role in the architecture
Makes `make_wavs` importable as a package so that the relative imports used throughout the tree (`.conf`, `.logger`, `.tts`, `.make_wavs`) resolve, and so that `python -m make_wavs` locates `make_wavs/__main__.py`. That entry point is the exact command `cool-tts/matchbox.toml` execs for the `ui.TextToSpeech` intent (`uv run python -m make_wavs --intent-server`) and the `taskipy` task `make_wavs` in `pyproject.toml`.

## Key exports / API
- None. No symbols defined or re-exported.
- Establishes `make_wavs` as a regular package so the sibling modules (`conf.py`, `logger.py`, `make_wavs.py`, `__main__.py`) and the `tts/` subpackage are addressable via relative imports.

## Dependencies
- Imports: nothing.
- Used by: implicitly by any `import make_wavs` / `python -m make_wavs` (via `make_wavs/__main__.py`, the `matchbox.toml` intent exec, and the `pyproject.toml` taskipy task).

## Notes
- Keep empty unless adding package-level exports; nothing in the repo depends on this file defining names.
