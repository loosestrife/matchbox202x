# tests/test_cool_terminal.js

## Purpose
Integration test for the `term.GetOutStream` intent: it verifies that `cool-service-lighter`/`xbus-daemon` auto-launches `cool-terminal` on demand, that the PTY round trip works over a ReadableStream XBLOB (fd-rights), and that the same flow works through the HTTP bridge for the 80x24 HTML card.

## Role in the architecture
Exercises the "service lighter auto-launches services" part of the architecture (README: `matchbox-service-lighter` launches headless clients in response to intent requests) plus the XBLOB ReadableStream/fd-rights transport from `polyfills.md`. The client speaks raw X11 XINTENT V0 (`term.GetOutStream` SYN with an input ReadableStream blob in `dataBlob`) against a live router, then repeats the flow over plain HTTP (`POST /xblob`, `POST /intent/term/GetOutStream`, `PUT`/`GET /xblob/:id`) to prove the web card path. It depends on `cool-service-lighter/index.js` (spawns `cool-terminal` and `xbus-daemon`), `cool-terminal/index.js` (the PTY service), and `cool-http-bridge` (HTTP endpoints).

## Key exports / API
- No exports; self-running `runTests()`. Uses `bun:ffi` to `dlopen` `libc.so.6` and call `pipe(2)` for the stdin pipe.
- Test cases:
  1. **X11 intent path** — create an OS pipe, wrap the read-end as a `ReadableStream` XBLOB (`_dataType: 'fd-rights'`, `contentEncoding: 'fd-rights'`, `data: /proc/<pid>/fd/<fd>`), send `term.GetOutStream` (SYN, txId 777). Asserts `term.GetOutStreamResponse` with `status === 'ok'`, `tty` starting with `/dev/pts/`, and a non-zero output blob id. Then reads the output blob via `XBlobRead` with `receiveFd/acceptReadableStream`, asserts the fd is a FIFO, writes `echo "COOL_TERMINAL_RESULT=$((20 + 22))"\nexit\n` to the pipe, and asserts `COOL_TERMINAL_RESULT=42` appears in the streamed output (5 s timeout).
  2. **HTML card + HTTP bridge path** — `GET /apps/cool-terminal` must be 200 and contain `data-cols="80" data-rows="24"` and `--phosphor-green: #33ff33`; `POST /xblob` to create a `tty-stdin` ReadableStream; `POST /intent/term/GetOutStream` with `X-Channel-Control: SYN`, `X-Attached-Blob-Id`, `Prefer: return=minimal`; extract the reply's attached blob id from the multipart; stream `GET /xblob/<outId>` while `PUT /xblob/<inId>` sends `echo "WEB_CARD_80X24_OK=$((50 + 50))"\nexit\n` + `eof: true`; asserts `WEB_CARD_80X24_OK=100` in the streamed bytes.
- Pass prints `[VERIFICATION PASSED] ...`; exit 0.

## Dependencies
- Imports: `assert`, `fs`, `net`, `path`, `child_process`, `bun:ffi`, `../x11-promises/x11-promises`, `../x11-promises/xintent`.
- Used by: invoked by `tests/run_all_tests.sh` (step 10, `bun tests/test_cool_terminal.js`). Referenced by `docs/files/cool-terminal/index.html.md` and `index.js.md`.

## Notes
- Self-reexecutes under `xvfb-run -a` unless `XVFB_RUNNING=1` is already set (so it can be run bare or inside the shared Xvfb of `run_all_tests.sh`); run with `bun tests/test_cool_terminal.js` from the repo root.
- Port: `PORT` env, else a free port is probed via a temporary `net.createServer()`; `XINTENT_PORT` is set to the same value for the child. Sets `XBLOB_SOCKET_PATH=/tmp/xblob-term-test-<pid>.sock` for both the lighter and itself.
- Requires `xvfb-run`, `bun`, and a PTY-capable environment (`/dev/pts`). Cleanup SIGTERMs the lighter and unlinks the socket; 2.5 s fixed delay before assuming the lighter is up.
- Timeouts: 10 s for the X11 response, 5 s for the pipe output.
