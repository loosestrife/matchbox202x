# cool-tts/make_wavs/tts/tts_piper.py

## Purpose
Piper TTS backend. Loads a Piper voice (ONNX) and synthesizes text to int16 samples, auto-downloading the model files from Hugging Face on first use.

## Role in the architecture
The default engine (`conf.tts` defaults to `"piper"`) behind `TTS_REGISTRY['piper']`. Because it is the default and the only backend whose third-party dependency (`piper-tts`) is actually enabled in `pyproject.toml`, it is the backend that ships out of the box for the `ui.TextToSpeech` intent.

## Key exports / API
- Module constants:
  - `BASE_DIR` — directory of this file.
  - `MODEL_NAME` = `en_US-libritts-high.onnx`, `CONFIG_NAME` = `en_US-libritts-high.onnx.json`.
  - `DEFAULT_MODEL_PATH` / `DEFAULT_CONFIG_PATH` — `BASE_DIR / <name>`.
  - `MODEL_URL` / `CONFIG_URL` — `huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/libritts/high/<name>`.
  - `logger = Logger(module='tts_piper')`.
- `ensure_model_files(m_path, c_path)` — downloads missing config/model from the HF URLs via `urllib.request.urlretrieve`, creating parent dirs.
- `normalize(samples)` — peak-normalizes a float/int array to int16 (`*32767*0.95`).
- `class PiperTTS`:
  - `__init__(self, model_path=None, config_path=None)` — lazily imports `piper.PiperVoice`; resolves paths (arg → default → CWD-relative); calls `ensure_model_files`; `self.voice = PiperVoice.load(...)`; `self.sample_rate` from the voice config.
  - `generate_samples(self, text | list[str])` — joins a list of chunks, runs `self.voice.synthesize(text)` over chunks, converts each `audio_int16_bytes` via `np.frombuffer`, normalizes, concatenates → `(full_audio, self.sample_rate)` (empty int16 array if no audio).

## Dependencies
- Imports: stdlib (`os`, `urllib.request`, `pathlib`), third-party `numpy`; internal `..logger` (`Logger`); lazily `piper` (`PiperVoice`).
- Used by: `make_wavs/tts/__init__.py` (registered as `'piper'`).

## Notes
- First run performs a network download (Hugging Face) into the package directory — needs write access and outbound HTTPS.
- The `--voice` flag (`conf.voice`, default `af_nova`) is *not* used by this backend; the voice is fixed to the `en_US-libritts-high` model files.
- `piper-tts>=1.7.0` is the only TTS-engine dependency enabled in `pyproject.toml`.
