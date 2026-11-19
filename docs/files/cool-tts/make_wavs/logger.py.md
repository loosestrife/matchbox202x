# cool-tts/make_wavs/logger.py

## Purpose
Minimal stderr logger for the cool-tts Python service. Provides a `Logger` class with leveled methods and a ready-to-use module singleton.

## Role in the architecture
Shared logging utility across the cool-tts pipeline: the driver (`make_wavs/make_wavs.py`) uses the `logger` singleton for intent-server diagnostics, the Piper backend uses a `Logger` instance tagged `tts_piper`, and `tests/test_tts.py` exercises the class in CI. Because the intent-server protocol carries NNJSON frames on **stdout**, all log output is deliberately written to **stderr** so it never corrupts the frame stream.

## Key exports / API
- `class Logger`:
  - `__init__(self, module=None, **kwargs)` — optional module tag for the prefix.
  - `_log(self, level, args, kwargs)` — formats and writes; supports `exc_info=True` (prints traceback) or `exc_info=(type, value, tb)` tuple.
  - `info(*args, **kwargs)`, `error(...)`, `warn(...)`, `warning(...)`, `debug(...)`, `trace(...)` — `warning` is an alias of `warn`.
- `logger = Logger(module='cool-tts')` — module-level singleton used by the driver.

## Dependencies
- Imports: `sys`, `traceback` (stdlib only).
- Used by: `make_wavs/make_wavs.py` (imports `logger`), `make_wavs/tts/tts_piper.py` (imports `Logger`, instantiates with `module='tts_piper'`), `tests/test_tts.py` (imports `Logger` for unit tests).

## Notes
- Output format: `[LEVEL] [module] message` to stderr, with an explicit `sys.stderr.flush()` after each line so logs are not buffered when the process is piped by the matchbox202x service launcher.
- No log-level filtering or file handlers; everything is always emitted to stderr.
