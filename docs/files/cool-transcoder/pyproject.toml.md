# cool-transcoder/pyproject.toml

## Purpose
Python project metadata and packaging configuration for the cool-transcoder service.

## Role in the architecture
Declares the service as a Python 3.10+ package with the two runtime deps the XINTENT/X11 integration needs (`websockets`, `python-xlib`). In practice the service is run via `uv run` (PEP 723 inline metadata in `cool_transcoder.py`) or directly from the working tree, so this file mainly provides the console-script entry point for an installed layout.

## Key exports / API (all entries)
- `[project]`
  - `name = "cool-transcoder"`
  - `version = "0.1.0"`
  - `description = "FFmpeg Media Transcoder Service for Matchbox XIntent"`
  - `requires-python = ">=3.10"`
  - `dependencies = ["websockets>=12.0", "python-xlib>=0.33"]`
- `[project.scripts]`
  - `cool-transcoder = "cool_transcoder:main"`
- `[tool.setuptools]`
  - `py-modules = ["cool_transcoder"]`

## Dependencies
- Imports: none (data file).
- Used by: Python packaging tooling for this package; the `cool-transcoder` console-script entry point.

## Notes
- `py-modules` lists only `cool_transcoder`; `transcoder_helpers.py` is not declared, so a plain `pip install .` would not ship the helpers module — the working-tree `uv run` / direct-exec paths (used by `matchbox.toml`) are what the repo actually relies on.
- The `websockets` dependency is inherited from the PEP 723 block; the file itself only imports it as an availability check.
