# tests/test_fd_rights_python.py

## Purpose
Python test that the `libxintent.py` client (`x11-promises/xintent_xlib.py`, class `XIntentXlibClient`) can retrieve an XBLOB with `Content-Encoding: fd-rights` (file-path fallback accepted) over the UNIX domain socket (`XBLOB_SOCKET_PATH`) without falling back to X11 properties.

## Role in the architecture
Verifies the Python side of the XINTENT/XBLOB V0 stack against the Node/bun supervisor stack. It copies a real file onto the clipboard via `final-copy-pro.js` (which creates a file-backed XBLOB), then reads that blob id back through the Python client's `blob_read()` — proving the cross-language client library can consume `fd-rights` blobs served by the local XBlob host over the socket path, as described in `polyfills.md` ("Content-Encoding: fd-rights" / client libraries transforming fd-rights into file paths).

## Key exports / API
- No exports; `run_test()` under `if __name__ == "__main__"`, exits 0/1.
- Test steps:
  1. If not already inside Xvfb (`XVFB_RUNNING` unset and `xvfb-run` on PATH), re-exec itself under `xvfb-run -a`, preferring the repo venv python at `/home/user/matchbox202x/.venv/bin/python` if present, else `sys.executable`.
  2. Write `/tmp/test_fd_rights_sample.txt` with marker text; spawn `cool-service-lighter/index.js` (absolute path) with `bun`; wait 2.5 s.
  3. Run `bun /home/user/matchbox202x/final-copy-pro.js /tmp/test_fd_rights_sample.txt`; parse `dataBlob:` from its stdout to get the blob id (fail if none).
  4. `XIntentXlibClient(app_id="test-python-fd-rights", display_name=display)` → `blob_read(blob_id)`.
  5. Pass conditions: result `_dataType`/`contentEncoding` contains `fd-rights` or `file-path`, OR `data` contains the file content / file path / starts with `/proc/`. Prints `[VERIFICATION PASSED]` accordingly.
- `finally` cleanup: terminate/kill the lighter, remove the temp file.

## Dependencies
- Imports (Python stdlib): `os`, `shutil`, `subprocess`, `sys`, `time`; plus `XIntentXlibClient` from `xintent_xlib` (path-inserted `x11-promises/` from the repo).
- Used by: `tests/run_all_tests.sh` (step 5, `uv run python3 /home/user/matchbox202x/tests/test_fd_rights_python.py`).
- Drives: `cool-service-lighter/index.js`, `final-copy-pro.js` (absolute paths, repo must be at `/home/user/matchbox202x`).

## Notes
- Port from `PORT`/`XINTENT_PORT` env, default 12356. `DISPLAY` defaults to `:99` inside Xvfb.
- Run with `uv run python3 tests/test_fd_rights_python.py` (or plain `python3`) from the repo root; the script relaunches itself under `xvfb-run -a` when no `DISPLAY`-hosted Xvfb is assumed.
- `sys.argv` is forwarded to the re-exec'd child (so args pass through).
- Hardcoded absolute paths: supervisor and final-copy-pro at `/home/user/matchbox202x/...`; venv python check also hardcoded.
- No per-step timeouts except the 2.5 s supervisor settle and 3 s terminate wait.
