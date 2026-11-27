# cool-tts/tests/test_tts.py

## Purpose
Unit test suite for the cool-tts Python service: the `Logger` utility and the `ReverbTTS` backend (exercised against an injected fake `reverb_tts` module). Standard `unittest` based.

## Role in the architecture
The only Python test in `cool-tts/` and the thing CI runs for the Python services. The `test-python-services` job in `.github/workflows/test.yml` executes `python3 -m unittest discover -s cool-tts/tests`, so this file is what keeps the cool-tts tree green on push/PR.

## Key exports / API
- Path setup: inserts `<repo>/cool-tts`, `<repo>/cool-tts/make_wavs`, and `<repo>/x11-promises` onto `sys.path`.
- `from logger import Logger` (i.e. `make_wavs/logger.py`); optional `numpy` import guarded by `HAS_NUMPY`.
- `class TestCoolTTSLogger(unittest.TestCase)`:
  - `test_logger_levels` — constructs `Logger(module="test")` and calls `info`, `error`, `warn`, `warning`, `debug`, `trace`.
  - `test_logger_exception_formatting` — raises a `ValueError`, catches it, and logs with `exc_info=True` to exercise traceback formatting.
- `_make_fake_reverb_module(sample_rate=24000, voice_lang="en")` — builds a fake `reverb_tts` module: MagicMock `TTS`/`Voice` classes; a fake model whose `preset_voice`/`voice` return a fake voice (with `language`) and whose `generate` returns a 4-sample float32 array.
- `class TestReverbTTS(unittest.TestCase)` (skipped unless numpy is available):
  - `setUpClass` — imports `conf`, `TTS_REGISTRY`, `ReverbTTS`, `DEFAULT_MODEL`, `DEFAULT_VOICE` with `sys.argv` patched to `["make_wavs", "--intent-server"]`.
  - `test_registry_contains_reverb` — asserts `conf.tts == "reverb"`, `"reverb"` is in `TTS_REGISTRY`, and `TTS_REGISTRY["reverb"] is ReverbTTS`.
  - `test_preset_voice_and_generate_samples` — `ReverbTTS(variant="int8", voice="pl_male_standard", speed=1.2)` → `TTS.from_pretrained(DEFAULT_MODEL, variant="int8", device=None)`, `preset_voice("pl_male_standard")`, and `generate("Cześć świecie", voice, "pl", speed=1.2)`; output is int16, length 4, peak `int(32767 * 0.95)`; with `_get_conf` patched to `None`, bare `ReverbTTS()` falls back to `preset_voice(DEFAULT_VOICE)`.
  - `test_voice_cloning_and_saved_voice_file` — `ref_audio`/`ref_text` set → `model.voice("ref.wav", "Hello world.", language="en")` (zero-shot clone); list input `["Hello", "again"]` is joined and `generate("Hello again", voice, "en", speed=1.0)`; a saved-voice file (temp `.json` path) → `Voice.load(path)`.
  - `test_empty_text_and_partial_ref_args` — whitespace-only text returns an empty int16 array without calling `generate`; `ref_audio` without `ref_text` raises `ValueError`.
  - `test_configure_rocm_env_for_gfx1035` — fake KFD nodes with `gfx_target_version 100305` → `_configure_rocm_env` sets `HSA_OVERRIDE_GFX_VERSION=10.3.0`; an already-set value (`11.0.0`) is left untouched.
- `__main__` guard: `unittest.main()`.

## Dependencies
- Imports: stdlib (`os`, `sys`, `tempfile`, `types`, `unittest`, `pathlib`, `unittest.mock`); optional `numpy`; internal `make_wavs/logger.py` (`Logger`), `make_wavs/conf.py` (`conf`), `make_wavs/tts` (`TTS_REGISTRY`), `make_wavs/tts/tts_reverb.py` (`ReverbTTS`, `DEFAULT_MODEL`, `DEFAULT_VOICE`, `_configure_rocm_env`).
- Used by: `.github/workflows/test.yml` (the `test-python-services` job, `python3 -m unittest discover -s cool-tts/tests`).

## Notes
- The ReverbTTS tests run against the fake `reverb_tts` module injected via `patch.dict(sys.modules, ...)` — they never load real torch or HF models, so they pass without `reverb-tts` installed (only `numpy` is required).
- The logger tests are unchanged from before; the `x11-promises` path insertion is still not strictly needed by these tests (imports resolve via the `make_wavs` dir).
