# cool-tts/tests/test_tts.py

## Purpose
Unit test suite for the cool-tts Python service, specifically the `Logger` utility. Standard `unittest` based.

## Role in the architecture
The only Python test in `cool-tts/` and the thing CI runs for the Python services. The `test-python-services` job in `.github/workflows/test.yml` executes `python3 -m unittest discover -s cool-tts/tests`, so this file is what keeps the cool-tts tree green on push/PR.

## Key exports / API
- Path setup: inserts `<repo>/cool-tts/make_wavs` and `<repo>/x11-promises` onto `sys.path`.
- `from logger import Logger` (i.e. `make_wavs/logger.py`).
- `class TestCoolTTSLogger(unittest.TestCase)`:
  - `test_logger_levels` — constructs `Logger(module="test")` and calls `info`, `error`, `warn`, `warning`, `debug`, `trace`.
  - `test_logger_exception_formatting` — raises a `ValueError`, catches it, and logs with `exc_info=True` to exercise traceback formatting.
- `__main__` guard: `unittest.main()`.

## Dependencies
- Imports: stdlib (`os`, `sys`, `unittest`, `pathlib`); internal `make_wavs/logger.py` (`Logger`).
- Used by: `.github/workflows/test.yml` (the `test-python-services` job, `python3 -m unittest discover -s cool-tts/tests`).

## Notes
- Despite the filename, only the `Logger` is tested; the TTS engines (`piper`/`kokoro`/`qwen3`) and the intent handler have no unit coverage here.
- The `x11-promises` path insertion is present but not strictly needed for these two logger tests (the logger import resolves via the `make_wavs` dir).
