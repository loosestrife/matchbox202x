# cool-tts/make_wavs/tts/tts_kokoro.py

## Purpose
Kokoro TTS backend, implemented on `kokoro_onnx` + `onnxruntime`. Wraps the Kokoro model into the `generate_samples` / `get_sample_generator` interface the driver expects.

## Role in the architecture
One of the three pluggable engines behind `TTS_REGISTRY['kokoro']`. Selected when `make_wavs` runs with `--tts kokoro`; `make_wavs.py` then calls `engine.generate_samples(text)` and writes the returned `(samples, rate)` to a WAV, which the intent-server mode ships out as an XBlob.

## Key exports / API
- `class KokoroTTS`:
  - `__init__(self)` — lazily imports `onnxruntime` and `kokoro_onnx`; builds an `InferenceSession` from `kokoro-v1.0.onnx` (with profiling + `ORT_ENABLE_ALL` graph optimization) and wraps it via `Kokoro.from_session(session, voices_path="voices-v1.0.bin")`.
    - If `ROCMExecutionProvider` is available, it is configured with `tunable_op_enable`, `tunable_op_tuning_enable`, and `miopen_conv_exhaustive_search` all on.
  - `get_sample_generator(self, text)` → `self.kokoro.create_stream(text, voice=conf.voice or "af_nova", speed=conf.speed, lang="en-us")` (streaming generator).
  - `generate_samples(self, text)` → `self.kokoro.create(text, voice=conf.voice or "af_nova", speed=conf.speed, lang="en-us")` (full `(samples, rate)`).

## Dependencies
- Imports: `..conf` (`conf`); lazily `onnxruntime` (`ort`) and `kokoro_onnx` (`Kokoro`).
- Used by: `make_wavs/tts/__init__.py` (registered as `'kokoro'`).

## Notes
- Header comment: on ROCm with consumer RDNA4 GPUs you may need `export MIOPEN_FIND_MODE=2`.
- Model files are loaded by relative name (`kokoro-v1.0.onnx`, `voices-v1.0.bin`), so they must exist in the process CWD (the `cool-tts` dir when launched via `uv run`).
- `kokoro-onnx` and `onnxruntime-rocm` are commented out in `pyproject.toml`, so this backend needs those installed separately.
- Language is hardcoded to `en-us`; speed comes from `conf`; voice comes from `conf.voice` (default `None`) with an `"af_nova"` fallback, so `--voice` is optional for this backend.
