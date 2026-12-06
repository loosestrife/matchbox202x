# tests/run_all_tests.sh

## Purpose
Bash entry point for the monorepo's integration test suite. It runs the 13 in-scope test files under `tests/` sequentially inside a single `xvfb-run -a` (isolated Xvfb display), with `set -e` so any failure aborts the run.

## Role in the architecture
Top-level CI/manual harness for the XINTENT/XBLOB/XHTML live-migration stack. It standardizes the environment every test assumes (`PORT=12355`, `XINTENT_PORT=12355` exported both outside and inside the `xvfb-run` shell) and provides the X display that the `x11-promises` based tests require. It is the only file that orchestrates the whole suite; no other repo file invokes it (it is not referenced by `package.json` scripts or by `.github/workflows/test.yml`, which runs different, per-module test commands).

## Key exports / API
- No exports; it is a script. Exit code 0 only if all 13 steps pass (prints "ALL MATCHBOX 202X TESTS PASSED CLEANLY IN ISOLATED XVFB").
- Invoked test files, in exact order (all share the one Xvfb display and `PORT`/`XINTENT_PORT`=12355):
  1. `bun /home/user/matchbox202x/tests/test-xblob.js`
  1b. `bun /home/user/matchbox202x/tests/test_cool_blob_host_standalone.js`
  1c. `bun /home/user/matchbox202x/tests/test_xblob_numa_multihop.js`
  2. `bun /home/user/matchbox202x/tests/test_zero_copy_append_paste.js`
  3. `bun /home/user/matchbox202x/tests/test_final_copy_send_to.js`
  4. `bun /home/user/matchbox202x/tests/test-flammenwerfer-dlna.js`
  5. `uv run python3 /home/user/matchbox202x/tests/test_fd_rights_python.py`
  6. `bun /home/user/matchbox202x/tests/test-e2e-pipeline.js`
  7. `bun /home/user/matchbox202x/tests/test_transcode_mock_flammenwerfer.js`
  8. `bun /home/user/matchbox202x/tests/test_transcode_real_final_copy_pro.js`
  9. `bun /home/user/matchbox202x/tests/test_xhtml_live_migrate.js`
  10. `bun /home/user/matchbox202x/tests/test_cool_terminal.js`
  11. `bun /home/user/matchbox202x/tests/test_cool_terminal_live_migrate.js`

## Dependencies
- Imports: none (plain bash); uses `xvfb-run`, `bun`, and `uv` from the environment.
- Used by: not referenced by any script in the repo (no `package.json` script, no CI workflow, no `modules` entry); intended to be run directly by a developer/agent.

## Notes
- Run with `bash tests/run_all_tests.sh` (or `./tests/run_all_tests.sh`; the file has a `#!/usr/bin/env bash` shebang). Paths are absolute (`/home/user/matchbox202x/...`), so it assumes the repo lives at that path and must run on a host with `xvfb-run`, `bun`, and `uv` installed.
- Sibling test files NOT run by this script (run individually): `test_atd_espresso_live_migrate.js`, `test_atd_data_transfer.js`, `test_atd_process_text_bible.js` (the ATD orchestrators; need the Android SDK/ATD emulator), `test_readablestream_blob_promotion.py`, `test_transcode_pipeline.py`, and `test_intent_routing_policies.js` (intent-routing policy hot-swap; `bun tests/test_intent_routing_policies.js`). `mock-tts.js` is a daemon, not a test, and is spawned by `test-e2e-pipeline.js` instead.
- All 13 steps share one Xvfb display and port 12355; each test is expected to clean up after itself.
- Requires `bun` and `uv` on PATH; step 5 uses `uv run python3` for the Python fd-rights test.
- Steps 1b/1c are the multi-host blob coverage: `test_cool_blob_host_standalone.js` (standalone `cool-blob-host` without lighter, ICCCM manager selection for `XBLOB_X_SERVER_LOCAL_BLOB_HOST`, `XBLOB_NUMA_TOPOLOGY` publication, XBlob CRUD + `XBLOB_QUERY_BLOB_V0`) and `test_xblob_numa_multihop.js` (NUMA cost-table 3-hop DMA `user-server → user-desktop → user-laptop` with no direct laptop↔server link, plus the >300 KiB `INCR` property fallback whose `ui.Alert` routes to cool-notifications/zenity).
