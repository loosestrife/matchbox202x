# cool-tts/pyproject.toml

## Purpose
PEP-621 / uv project file for the cool-tts Python environment. Declares the package metadata, the (partially commented-out) dependency set, the Python version constraint, a script entry point, and taskipy task aliases.

## Role in the architecture
Defines the uv environment that the rest of the service depends on: `cool-tts/matchbox.toml`'s `[build]` runs `uv sync` and its `ui.TextToSpeech` intent runs `uv run python -m make_wavs --intent-server`, so this file governs which TTS backends are actually importable. In its current state only the Piper backend's dependencies are active, which is why `--tts piper` (the default) is the out-of-the-box engine.

## Key exports / API
Every key entry:
- `[project]`
  - `name = "pdf-to-audiobook"` (leftover name)
  - `version = "0.1.0"`
  - `description = "Convert PDF books into high-quality audiobooks using Kokoro TTS"`
  - `readme = "README.md"`
  - `dependencies` (active): `soundfile>=0.13.0`, `numpy>=1.26.0`, `piper-tts>=1.7.0`, `python-xlib>=0.33`
  - `dependencies` (commented out): `torch`, `torchvision`, `torchaudio`, `pymupdf`, `regex`, `num2words`, `beautifulsoup4`, `lxml`, `kokoro>=0.9.0`, `qwen-tts`, `taskipy>=1.14.1`, `chonkie[model2vec,st]>=1.7.0`, `ollama>=0.6.2`, `kokoro-onnx>=0.6.1`, `onnxruntime-rocm>=1.22.2.post3`
  - `requires-python = ">=3.11,<3.13"`
- `[project.scripts]`
  - `pdf-to-audiobook = "cli:main"`
- `[tool.taskipy.tasks]`
  - `nougat` — `uvx --python 3.11 --with 'transformers<4.36.0' --with 'albumentations<1.4.0' --with 'pypdfium2>=4.0.0,<4.25.0' --extra-index-url https://download.pytorch.org/whl/rocm7.2 --from nougat-ocr nougat`
  - `make_wavs` — `python -m make_wavs`
  - `math2text` — `python -m math2text`
- Commented-out: `[tool.uv.index]` `pytorch-rocm` (URL `https://download.pytorch.org/whl/nightly/rocm7.2`) and `[tool.uv.sources]` routing `torch`, `torchaudio`, `torchvision`, `pytorch-triton-rocm`, `triton-rocm` to that index.

## Dependencies
- Imports: n/a (TOML config, not code).
- Used by: `uv` (via `uv sync` / `uv run` from `matchbox.toml`); the sibling `uv.lock` records the resolved environment.

## Notes
- The `name`, `description`, and the `pdf-to-audiobook = "cli:main"` script are leftovers from an earlier PDF→audiobook project; there is no `cli` module in `cool-tts/`, so that entry point cannot run as-is.
- `kokoro`/`qwen3`/`chonkie` engines and their deps are commented out, so only Piper is installed by default — matching the `conf.py` default of `--tts piper`.
- `requires-python` caps at `<3.13`, yet `__pycache__` contains `cpython-313` artifacts (run under a system 3.13 interpreter at some point).
