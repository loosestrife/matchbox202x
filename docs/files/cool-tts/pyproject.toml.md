# cool-tts/pyproject.toml

## Purpose
PEP-621 / uv project file for the cool-tts Python environment. Declares the package metadata and the active dependency set; the reverb-tts/torch-family dependencies, the Python version pin, and the uv index routing for the ROCm torch family are all commented out (optional/disabled).

## Role in the architecture
Defines the uv environment that the rest of the service depends on: `cool-tts/matchbox.toml`'s `[build]` runs `uv sync` and its `ui.TextToSpeech` intent runs `uv run python -m make_wavs --intent-server`, so this file governs which TTS backends are actually importable. In its current state only the Piper backend's dependencies are active (`piper-tts`), which is why `--tts piper` (the default) is the out-of-the-box engine; `reverb-tts` (plus the ROCm torch family), kokoro, and qwen3 are all commented out, as are the `requires-python` pin, the `[[tool.uv.index]] pytorch-rocm` block, the `[tool.uv.sources]` block, and the `[tool.uv]` environments block.

## Key exports / API
Every key entry:
- `[project]`
  - `name = "cool-tts"`
  - `version = "0.1.0"`
  - `description = "TTS for X"`
  - `dependencies` (active): `soundfile>=0.13.0`, `numpy>=1.26.0`, `piper-tts>=1.7.0`, `python-xlib>=0.33`
  - `dependencies` (commented out): `reverb-tts>=1.0.1`, `kokoro>=0.9.0`, `qwen-tts`, `torch>=2.14.0`, `torchvision`, `torchaudio`, `triton`, `triton-rocm`
  - `requires-python = "==3.12.*"` — commented out
- `[[tool.uv.index]]` — commented out: `name = "pytorch-rocm"`, `url = "https://download.pytorch.org/whl/rocm7.2"`, `explicit = true`
- `[tool.uv.sources]` — commented out; would route `torch`, `torchaudio`, `torchvision`, `triton`, `triton-rocm` to the `pytorch-rocm` index
- `[tool.uv]` — commented out: `environments = ["sys_platform == 'linux'"]`

## Dependencies
- Imports: n/a (TOML config, not code).
- Used by: `uv` (via `uv sync` / `uv run` from `matchbox.toml`); the sibling `uv.lock` records the resolved environment.

## Notes
- The torch family (`torch`/`torchvision`/`torchaudio`/`triton`/`triton-rocm`) would resolve from the explicit `pytorch-rocm` index (PyTorch ROCm 7.2 wheels), not PyPI — hence `explicit = true` plus the `[tool.uv.sources]` routing — but that whole block is currently commented out.
- `requires-python = "==3.12.*"` (exact Python 3.12 pin) and the `[tool.uv]` Linux-only environment marker are both commented out, so neither is currently enforced.
- No `[project.scripts]` and no `[tool.taskipy.tasks]` — the earlier `pdf-to-audiobook`/`cli:main` script and the taskipy task aliases (`nougat`, `make_wavs`, `math2text`) have been removed; the project is driven via `uv run python -m make_wavs`.
- `reverb-tts` (with the torch family), `kokoro`, and `qwen3` and their deps are all commented out, so `--tts reverb`/`kokoro`/`qwen3` need those installed separately — matching the `conf.py` default of `--tts piper`, whose only backend dep (`piper-tts`) is active.
