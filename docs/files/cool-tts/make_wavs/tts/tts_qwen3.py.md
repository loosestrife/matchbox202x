# cool-tts/make_wavs/tts/tts_qwen3.py

## Purpose
Qwen3 TTS backend built on `qwen_tts` (`Qwen3TTSModel`) + PyTorch. Loads a pretrained Qwen3-TTS model and exposes the standard `generate_samples` / `get_sample_generator` interface.

## Role in the architecture
One of the three pluggable engines behind `TTS_REGISTRY['qwen3']`. Selected when `make_wavs` runs with `--tts qwen3`; the driver then writes the returned `(samples, rate)` to a WAV and, in intent mode, ships it as an XBlob. It is the "higher quality" neural option relative to Piper.

## Key exports / API
- `class Qwen3TTS`:
  - `__init__(self, model_name="Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice")` — lazily imports `torch` and `qwen_tts.Qwen3TTSModel`; picks `cuda` if available else `cpu`; `Qwen3TTSModel.from_pretrained(model_name, device_map=..., dtype=bfloat16|float32, attn_implementation="eager")`; `self.sample_rate = 24000`.
  - `get_sample_generator(self, text)` — streams `model.generate_stream(text, speaker=Serena, language="auto", speed=conf.speed)`; yields `(tensors[0], rate)`; if a step yields more than one tensor it prints the count and raises `ValueError('too many wavs')`.
  - `generate_samples(self, text | list[str])` — `model.generate_custom_voice(text, speaker="Serena", language="auto", speed=conf.speed)` → `(np.concat([normalize(s) for s in sampleses]), rate)`.
- `normalize(samples)` — peak-normalizes to int16 (`*32767*0.95`), same scheme as the Piper backend.

## Dependencies
- Imports: third-party `numpy`; internal `..conf` (`conf`); lazily `torch` and `qwen_tts` (`Qwen3TTSModel`).
- Used by: `make_wavs/tts/__init__.py` (registered as `'qwen3'`).

## Notes
- Potential bugs (as written): `get_sample_generator` references the bare name `Serena` (line 25) instead of the string `"Serena"` — would raise `NameError`; and `generate_samples` calls `np.concat`, which is not a real numpy API (numpy exposes `np.concatenate`) — would raise `AttributeError`.
- The `torch` / `qwen-tts` dependencies are commented out in `pyproject.toml`, so this backend needs those installed separately.
- Speaker is hardcoded (`"Serena"` in `generate_samples`); CustomVoice supports built-in presets like `Ryan`, `Vivian`, `Serena`. `language="auto"`.
