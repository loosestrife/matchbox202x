# cool-tts/make_wavs/tts/tts_reverb.py

## Purpose
Reverb-TTS backend. Wraps the `reverb_tts` package (Hugging Face model `software-mansion/Reverb-TTS`) and synthesizes text to int16 samples via the `generate_samples` interface, supporting preset voices, saved voice files, and zero-shot voice cloning from a reference audio clip.

## Role in the architecture
The optional engine behind `TTS_REGISTRY['reverb']` (the `conf.tts` default is now `"piper"`). Its dependency (`reverb-tts`) is commented out in `pyproject.toml` (along with the torch family), so it does not ship out of the box for the `ui.TextToSpeech` intent until those deps are uncommented and installed.

## Key exports / API
- Module constants:
  - `DEFAULT_MODEL` = `software-mansion/Reverb-TTS`.
  - `DEFAULT_VOICE` = `en_female_narrator`.
  - `DEFAULT_VARIANT` = `int8`.
  - `KFD_NODES_DIR` = `Path("/sys/class/kfd/kfd/topology/nodes")`.
  - `logger = Logger(module="tts_reverb")`.
- `_configure_rocm_env(nodes_dir=KFD_NODES_DIR)` — scans `<nodes_dir>/*/properties` for `gfx_target_version`; when the version is `100301`–`100309` (RDNA2, e.g. gfx1035 / Radeon 680M) and `HSA_OVERRIDE_GFX_VERSION` is unset, sets it to `"10.3.0"` so the ROCm PyTorch wheels (which lack native kernels for these chips) do not SIGSEGV on the first GPU op. No-op when the env var is already set, the nodes dir is missing, or properties files fail to read (`OSError` swallowed).
- `normalize(samples)` — peak-normalizes an array to int16 (`/max(abs) * 32767 * 0.95`); empty or all-zero input passes through as int16.
- `_get_conf()` — lazily imports `..conf` and returns the `conf` namespace; returns `None` if the import fails.
- `class ReverbTTS`:
  - `__init__(self, model_name=DEFAULT_MODEL, variant=None, voice=None, language=None, speed=None, ref_audio=None, ref_text=None, device=None)` — calls `_configure_rocm_env()`; lazily imports `reverb_tts` (`TTS`, `Voice`), raising a helpful `ImportError` if the package is missing; back-fills `None` args from `make_wavs.conf` (via `_get_conf()`; `variant` falls back to `DEFAULT_VARIANT`, `speed` to `1.0`); raises `ValueError` if exactly one of `ref_audio`/`ref_text` is given; loads `self.model = TTS.from_pretrained(model_name, variant=..., device=...)`; then resolves the voice by priority: (a) zero-shot clone `self.model.voice(ref_audio, ref_text, language=language or "en")` when both ref args are set, (b) saved voice file via `Voice.load(voice)` when `Path(voice).is_file()` (e.g. `.npz`/`.json`), (c) preset `self.model.preset_voice(voice or DEFAULT_VOICE)`. Sets `self.language` (arg, else the voice's `language`), `self.speed = float(speed)`, and `self.sample_rate` from the model.
  - `generate_samples(self, text | list[str])` — joins a list of chunks with spaces and strips; empty text returns `(empty int16 array, sample_rate)` without calling `generate`; otherwise `self.model.generate(text, self.voice, self.language, speed=self.speed)` → `(normalize(samples), sample_rate)`.

## Dependencies
- Imports: stdlib (`os`, `pathlib`), third-party `numpy`; internal `..logger` (`Logger`); lazily `reverb_tts` (`TTS`, `Voice`) and `..conf`.
- Used by: `make_wavs/tts/__init__.py` (registered as `'reverb'`).

## Notes
- First run downloads the HF model weights (`software-mansion/Reverb-TTS`) through `TTS.from_pretrained` — needs outbound HTTPS and a writable HF cache.
- Zero-shot voice cloning requires **both** `--ref-audio` and `--ref-text` (the exact transcript); providing only one is a `ValueError` at construction.
- The ROCm RDNA2 workaround runs before `reverb_tts` (and thus torch) is imported; a user-set `HSA_OVERRIDE_GFX_VERSION` is always respected.
- `reverb-tts>=1.0.1` is commented out in `pyproject.toml`, alongside the torch family (`torch`/`torchvision`/`torchaudio`/`triton`/`triton-rocm`) and the `pytorch-rocm` index/source routing — this is an optional backend by default; uncomment those lines to enable it.
