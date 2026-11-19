# tests/test_final_copy_send_to.js

## Purpose
Test that `final-copy-pro.js` can send a file's fd via the `fs.SendTo` intent to `cool-clips`, and that `cool-clips` receives the fd and can read from it.

## Role in the architecture
Exercises the `fs.SendTo` intent flow (README §1.1: `fs.SendTo` as a registered intent type) with an actual file-descriptor payload rather than a text clipboard copy — the "XBlobs can only be sent in the blob fields of messages" path where the data blob carries the file. It is the lightest of the fd-transfer tests: no explicit X11 assertion on the receiving side, just "the pipeline completed without error". Depends on `xbus-daemon` (auto-launched if the router is not already reachable), `cool-service-lighter` (HTTP bridge + xaudio-node), and `cool-clips.js` (clipboard daemon as the SendTo sink).

## Key exports / API
- No exports; self-running `runTest()` with `cleanup()`.
- Test steps:
  1. Kill any listener on port 12355/tcp; connect to the X display; `ensureServices`:
     - If no XINTENT router window is detected, auto-launch `xbus-daemon/index.js` (1.2 s settle).
     - Spawn `cool-service-lighter/index.js` with `PORT=12355`, `XINTENT_PORT=12355` (1.5 s settle).
     - Spawn `cool-clips.js` (1.2 s settle).
  2. Write `/tmp/test_send_to_fd.txt` with content `Hello SendTo FD Test Content 7777`.
  3. Run `bun final-copy-pro.js --intent fs.SendTo --app cool-clips /tmp/test_send_to_fd.txt` and print its stdout.
  4. Assert only by completion: if no exception, print `✅ [PASSED] Final-Copy-Pro SendTo FD test completed successfully!` and exit 0.
- `cleanup()` SIGKILLs clips/lighter/bus procs and unlinks the temp file.

## Dependencies
- Imports: `fs`, `path`, `child_process` (`spawn`, `execSync`), `../x11-promises/x11-promises`, `../x11-promises/xintent`.
- Used by: `tests/run_all_tests.sh` (step 3, `bun tests/test_final_copy_send_to.js`).
- Drives: `xbus-daemon/index.js`, `cool-service-lighter/index.js`, `cool-clips.js`, `final-copy-pro.js`.

## Notes
- Hardcodes port 12355 (matches `run_all_tests.sh`); uses `$DISPLAY` from the environment — it does NOT spawn its own Xvfb, so it must run inside an existing X session (e.g., the `xvfb-run` of `run_all_tests.sh`).
- Run with `bun tests/test_final_copy_send_to.js` (or `node`) from the repo root.
- Weak assertion: it does not verify `cool-clips` actually read the fd content, only that `final-copy-pro.js --intent fs.SendTo` exited 0 and no X11 error was thrown.
- Fixed settle delays (1.2/1.5/1.2 s) instead of readiness polling.
