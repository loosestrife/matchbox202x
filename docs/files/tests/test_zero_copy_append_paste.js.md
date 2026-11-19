# tests/test_zero_copy_append_paste.js

## Purpose

Bun script testing **zero-copy file descriptor passing** and **live append paste**: a file is copied to the clipboard via the real `final-copy-pro.js` CLI (which hands the file over as fd-rights rather than a byte copy), pasted once, then **appended to on disk**, and pasted a second time — the second paste must dynamically stream the *updated* file content, proving the clipboard holds a live fd-rights reference to the file rather than a snapshot.

## Role in the architecture

Exercises the fd-rights clipboard contract end to end across three real components:

1. `final-copy-pro.js` — the CLI that turns a path into a clipboard fd-rights blob (`_dataType: "fd-rights"`, `contentEncoding: "fd-rights"`).
2. **cool-clips** (`cool-clips.js`) — the clipboard daemon that owns the X11 `CLIPBOARD` selection and serves pastes by resolving the stored fd-rights back into a readable stream (so on-disk appends are visible to later pastes).
3. **xbus-daemon / cool-service-lighter** — the X11 intent router + supervisor stack the above both register with.

The paste itself is a genuine X11 selection conversion (`CLIPBOARD` → `UTF8_STRING` via `XSEL_DATA`), so the test doubles as a protocol-level check that a remote (fd-backed) clipboard target behaves like a normal selection owner.

It is step 2 of `tests/run_all_tests.sh` (under `xvfb-run -a`); the script assumes `DISPLAY` is available and auto-launches the stack itself.

## Key exports / API

No exports — standalone script. Internals:

- `ensureServices(X, root)` — connects to the router (auto-spawning `xbus-daemon/index.js` if no router window is found), then spawns `cool-service-lighter/index.js` (env `PORT=12355`/`XINTENT_PORT=12355`) and `cool-clips.js` with fixed settle delays.
- `pasteClipboardText()` — opens a new X11 client window (`test-paste-client`), deletes any stale `XSEL_DATA` property, issues `ConvertSelection(CLIPBOARD → UTF8_STRING, XSEL_DATA)` on the client window, then awaits the selection event (type 31 from `requestor === clientWin`) and reads the property; 3 s timeout resolves `null`.
- `runTest()` — the 5-step sequence below; prints `✅ [PASSED]` and exits 0, or prints `FAILED:` and exits 1.
- `cleanup()` — SIGKILLs cool-clips, lighter, and (if auto-spawned) the xbus-daemon; unlinks the temp file.

Steps: (1) write `/tmp/test_zero_copy_append.txt` with `Line 1: Initial content\n`; (2) `bun final-copy-pro.js <TEST_FILE>` (stdio inherit) to copy it to the clipboard; (3) paste #1 must contain `Line 1: Initial content`; (4) `fs.appendFileSync` `Line 2: Appended live content\n` to the same file on disk; (5) paste #2 must contain `Line 2: Appended live content`.

## Dependencies

Imports:
- Node/Bun built-ins: `fs`, `path`, `child_process` (`spawn`, `execSync`).
- `x11-promises/x11-promises.js` (`require('../x11-promises/x11-promises')`): `x11.createClientWithPromises()`, plus the `X` client API used here — `InternAtom`, `DeleteProperty`, `ConvertSelection`, `GetProperty`, `on('event', ...)`.
- `x11-promises/xintent.js` (`require('../x11-promises/xintent')`): `connectToRouter(X, root[, ?])`, `createClientWindow(X, root, name)`.

Used by:
- `tests/run_all_tests.sh` (step 2 of 11, right after `test-xblob.js`).

## Notes

- Shebang is `#!/usr/bin/env bun`; `run_all_tests.sh` invokes it with `bun` explicitly.
- Hard-coded service ports: the lighter always gets `PORT=12355`/`XINTENT_PORT=12355` inside `ensureServices` (the script does not read `process.env` for them), so it must not run concurrently with another stack bound to 12355.
- `pasteClipboardText()` opens a **fresh** X11 connection and router session per paste — deliberate, since each paste must exercise a real selection round-trip against cool-clips.
- Selection event filtering: only events with `ev.type === 31` (X SelectionRequest) from `ev.requestor === clientWin` are honored; anything else (or a 3 s silence) resolves `null`, which the assertions treat as failure.
- No assertion on exact file equality — only `includes()` of the expected lines — so extra clipboard framing/whitespace is tolerated.
- `busProc` is only killed in cleanup if this test auto-spawned the daemon; a pre-existing xbus-daemon is left running (and reused).
