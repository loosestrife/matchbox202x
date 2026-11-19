# cool-terminal/index.js

## Purpose
The `cool-terminal` backend service: an XINTENT X11 client that handles `term.GetOutStream` intents by allocating a PTY, wiring the caller's input XBLOB (`ReadableStream`) to the pty master, and publishing pty output as a `ReadableStream` XBLOB using fd-rights.

## Role in the architecture
It is the UNIX side of the terminal app: the HTML card (`cool-terminal/index.html`) creates a stdin ReadableStream blob and fires `term.GetOutStream` over the bus; this service (launched via `exec = "bun run index.js"` in the manifest, i.e. by `cool-service-lighter`/`xbus-daemon`) resolves that blob's fd, writes it into the pty, and answers on the same XChannel with `term.GetOutStreamResponse` carrying the output blob. It therefore bridges XINTENT/XBLOB/XChannel protocols to `posix_openpt(3)` + `pipe(2)`, and supports `sys.ChannelRedirect` so a live-migrated card's channel can be retargeted to a new card window.

## Key exports / API
- No module exports; entry script (runs `startTerminalService()` at the end).
- `createOsPipe()` — `pipe(2)` via `bun:ffi` on `libc.so.6`.
- `allocatePtySession(payload = {})` — `posix_openpt`/`grantpt`/`unlockpt`/`ptsname` via FFI; accepts explicit `payload.tty`/`payload.device` path; unless `payload.spawnShell === false`, spawns `payload.command || payload.shell || $SHELL || /bin/sh` (`payload.args`) with stdio on the slave fd, `detached: true`, `TERM = payload.term || $TERM || 'xterm-256color'`.
- `parseBlobId(val)` — number or decimal/hex string → unsigned 32-bit wid.
- `attachInputStreamToTty(X, termWin, inBlobId, ttyFd)` — `xintent.XBlobRead(..., { receiveFd: true, acceptReadableStream: true })` → fd → `fs.createReadStream(null, { fd })` → `fs.writeSync(ttyFd, chunk)`.
- `createOutputStreamFromTty(X, termWin, ttyFd, ttyPath, session)` — `pipe(2)`, `xintent.XBlobCreate(..., { xblobType: 'ReadableStream', type: 'application/octet-stream', name: basename(ttyPath), data: '/proc/<pid>/fd/<outReadFd>', _dataType: 'fd-rights', contentEncoding: 'fd-rights' })`; pumps tty reads to the pipe write end; on close sends `xintent.XBlobStreamClosed` and, for keep-alive sessions, a `term.SessionClosed` event (`disposition: 'final'`) on the channel.
- `handleGetOutStreamIntent(X, termWin, frame)` — builds session (channel, clientWin, inBlobId, keepAlive from `Connection: keep-alive` or `keepChannelOpen`), attaches input, creates output blob, replies with `term.GetOutStreamResponse` (or lowercase `term.getOutStreamResponse` if request used `term.getOutStream`), `controlWord: 2` (FIN), `dataBlob: outBlobId`, payload `{ event, disposition: 'final', status: 'ok', tty }`.
- `startTerminalService()` — `xintent.init`, `x11.createClientWithPromises()`, `xintent.connectToRouter`, `createClientWindow('cool-terminal')`, `X.ChangeProperty` of the `MATCHBOX_TOML` window atom with embedded manifest; dispatches `XINTENT_INTENT_V0` (`term.GetOutStream` / `term.getOutStream`) and `XINTENT_EVENT_V0` (`sys.ChannelRedirect` → updates `session.clientWin` to `payload.newCardWin`).
- `MATCHBOX_TOML_MANIFEST` constant — `[app] id = "cool-terminal"` + `[intents."term.GetOutStream"] invocation = "X11"`.
- `activeSessions` — `Set` of live pty sessions.

## Dependencies
- Imports: `fs`, `path`, `child_process` (`spawn`), `bun:ffi` (`dlopen`, `FFIType`, `CString`, `ptr`), `../x11-promises/x11-promises`, `../x11-promises/xintent`, `../server-tools` (`Logger`).
- Used by: listed in `modules` (`./cool-terminal/index.js`); `cool-terminal/matchbox.toml` (`[intents."term.GetOutStream"] exec = "bun run index.js"`); spawned by `cool-service-lighter` in the integration tests (`tests/test_cool_terminal.js`, `tests/test_cool_terminal_live_migrate.js`, `tests/test_atd_espresso_live_migrate.js`).

## Notes
- Linux-only: hard `libc.so.6` FFI bindings for `posix_openpt`, `grantpt`, `unlockpt`, `ptsname`, `pipe`; PTY comes from `/dev/ptmx`.
- The output XBLOB's `data` field is an fd-rights path (`/proc/<pid>/fd/<readfd>`), not content — the receiving end must read it with `receiveFd: true` (XBLOB fd transfer).
- No port of its own: it is a pure X client (reads the session display like any X11 endpoint). `O_NOCTTY` is set on both `posix_openpt` and explicit-tty opens.
- `sys.ChannelRedirect` handling is what keeps a migrated card's open XChannel working after the card window moves hosts (see live-migration tests).
