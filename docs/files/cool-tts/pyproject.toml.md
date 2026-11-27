# cool-tts/pyproject.toml

## Purpose
PEP-621 / uv project file for the cool-tts Python environment. Declares the package metadata, the (mostly active) dependency set, the Python version pin, and the uv index routing for the ROCm torch family.

## Role in the architecture
Defines the uv environment that the rest of the service depends on: `cool-tts/matchbox.toml`'s `[build]` runs `uv sync` and its `ui.TextToSpeech` intent runs `uv run python -m make_wavs --intent-server`, so this file governs which TTS backends are actually importable. In its current state the Piper and Reverb-TTS backends' dependencies are active (plus the ROCm torch family), which is why `--tts reverb` (the default) is the out-of-the-box engine; only kokoro/qwen3 remain commented out.

## Key exports / API
Every key entry:
- `[project]`
  - `name = "cool-tts"`
  - `version = "0.1.0"`
  - `description = "TTS for X"`
  - `dependencies` (active): `soundfile>=0.13.0`, `numpy>=1.26.0`, `piper-tts>=1.7.0`, `reverb-tts>=1.0.1`, `python-xlib>=0.33`, `torch>=2.14.0`, `torchvision`, `torchaudio`, `triton`, `triton-rocm`
  - `dependencies` (commented out): `kokoro>=0.9.0`, `qwen-tts`
  - `requires-python = "==3.12.*"`
- `[[tool.uv.index]]`
  - `name = "pytorch-rocm"`, `url = "https://download.pytorch.org/whl/rocm7.2"`, `explicit = true`
- `[tool.uv.sources]` — routes `torch`, `torchaudio`, `torchvision`, `triton`, `triton-rocm` to the `pytorch-rocm` index
- `[tool.uv]`
  - `environments = ["sys_platform == 'linux'"]`

## Dependencies
- Imports: n/a (TOML config, not code).
- Used by: `uv` (via `uv sync` / `uv run` from `matchbox.toml`); the sibling `uv.lock` records the resolved environment.

## Notes
- The torch family (`torch`/`torchvision`/`torchaudio`/`triton`/`triton-rocm`) is resolved from the explicit `pytorch-rocm` index (PyTorch ROCm 7.2 wheels), not PyPI — hence `explicit = true` plus the `[tool.uv.sources]` routing.
- `requires-python` is pinned to exactly Python 3.12 (`==3.12.*`), and the `[tool.uv]` environment marker restricts installs to Linux.
- No `[project.scripts]` and no `[tool.taskipy.tasks]` — the earlier `pdf-to-audiobook`/`cli:main` script and the taskipy task aliases (`nougat`, `make_wavs`, `math2text`) have been removed; the project is driven via `uv run python -m make_wavs`.
- `kokoro`/`qwen3` and their deps are commented out, so `--tts kokoro`/`qwen3` need those installed separately — matching the `conf.py` default of `--tts reverb`.
