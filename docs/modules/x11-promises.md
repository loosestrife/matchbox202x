# x11-promises — XIntent / XBlob / XAudio / XChannel V0 client library (JS + Python port)

## Overview
Shared client library implementing the XINTENT, XBLOB, XAUDIO, and XCHANNEL V0 wire protocols from `polyfills.md` on top of X11: promise-wrapped X11 primitives, 32-byte ClientMessage frame encoding, router discovery, and the XBLOB data plane (create/read/write over unix socket or HTTP, with per-host `XBLOB_HOST_*` selection-owner resolution and multi-hop NUMA topology atom support). It exists in two parallel stacks with mirrored APIs — Node/Bun (JS) and python-xlib (Python) — and is the single place where the XMessageFrame/XChannelJsonFrame envelope, the txId/channel invariants, and at-rest blob serialization are defined. Every Node/Bun component in the monorepo and every Python XIntent service builds on it.

## Key files
- `x11-promises/x11-promises.js` — Promise wrapper over the `x11` npm package: `createClientWithPromises`, `seekResponsePacket`, and the atomic `internAtomExclusive( Retry)` claim trick.
- `x11-promises/xintent.js` — Main JS client API: router discovery, client-window creation, XBLOB data + control plane, XBLOB host/manager selection (`getLocalHostname`, `isXServerLocal`, `claimManagerSelection`), frame send/parse; re-exports frames, at-rest codec, and `getXBlobSocketPath`.
- `x11-promises/xintent-frames.js` — Pure wire layer: 32-byte ClientMessage buffers, SYN/FIN control words, typed senders for `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0`/`XAUDIO_*_V0` and XBLOB broadcast/destructor/stream-closed frames.
- `x11-promises/xintent-at-rest.js` — XBlob at-rest codec: `formatXBlobAtRest` / `parseXBlobAtRest` (CRLF header block + body, `{xblobType, type, size, name, data, _dataType}` shape).
- `x11-promises/xintent-blob-http.js` — Blob transport: `PUT /blobs` / `GET /blobs/0x…` over local UNIX socket or localhost HTTP, fd → `/proc/<pid>/fd/<n>` file-path hydration.
- `x11-promises/x11_promises.py` — python-xlib port of the JS foundation: `X11PromisesClient` (atom cache, ClientMessage dispatch, properties, selection owners), `HAS_XLIB` flag.
- `x11-promises/xintent_xlib.py` — `XIntentXlibClient`, the Python port of `xintent.js`: router connect, sub-windows, blob create/write/read/unlink, intent send/receive, event pump.
- `x11-promises/xintent_protocol.py` — Python frame helpers: data32 extraction, router validation, socket-path resolution, control-word resolution, payload-blob read+unlink, handler dispatch and response send.
- `x11-promises/xintent_at_rest.py` — Python at-rest codec; more permissive than JS (chunked framing, headerless JSON/str bodies, `SCM_RIGHTS` fd decode).
- `x11-promises/xintent_blob_http.py` — Python blob transport: raw-socket PUT/GET with `SCM_RIGHTS` fd collection, `post_process_blob_read_data`.
- `x11-promises/xintent.py` — `XIntentServer` entry point: dual-mode service over NNJSON stdin/stdout frames plus X11 ClientMessage; re-exports `XIntentXlibClient`, `SYN`/`FIN`/`SYN_FIN`.

## Architecture / how it works
The JS stack layers `x11-promises.js` (raw xlib → promises) ← `xintent-frames.js` (pure framing, live context injected via `setFrameContext`) ← `xintent.js` (public API) ← consumers, with `xintent-at-rest.js` and `xintent-blob-http.js` as the shared codec and transport. The Python stack mirrors it: `x11_promises.py` ← `xintent_at_rest.py` + `xintent_blob_http.py` + `xintent_protocol.py` ← `xintent_xlib.py` (`XIntentXlibClient`) ← `xintent.py` (`XIntentServer`).

Intent/data flow:
1. Client discovers the router as selection owner of `XCHANNEL` (preferred) then `XINTENT`, validated by `WM_NAME` ∈ {`XCHANNEL_BUSMASTER`, `XINTENT_ROUTER`}; a root `PropertyNotify` watcher re-resolves it.
2. Client creates its 1×1 window (`PropertyChangeMask`, `_NET_WM_PID`, `WM_CLASS`) — every XClientMessage needs a sender window.
3. JSON payload is serialized at-rest and PUT to the local XBlob host (host = selection owner of `XBLOB_HOST_<hostname>`; `XBLOB_SOCKET_PATH` unix socket first, HTTP fallback), yielding a 32-bit blob id, then `XBlobTransfer`red to the target window; `XBlobRead` likewise retries the local host's socket on a miss before HTTP.
4. An `XINTENT_INTENT_V0` / `XINTENT_EVENT_V0` / `XAUDIO_*_V0` XChannelJsonFrame is sent to the router as a ClientMessage: `[senderWin, txId/channel, controlWord, payloadBlob, dataBlob]`, with txId < 16777216 and channel ≥ 16777216 (SYN=1, FIN=2).
5. The service side reads and unlinks the payload blob, dispatches to the registered handler (window-specific first, then app-global), and sends the `<intent>Response` / `<intent>Error` event back through the router with `FIN` and `disposition: final|error`.
6. Blob hosts serve PUT/GET over their local sockets and promote BufferedReadableStream → Blob with `XBlobStreamClosed` (64-bit size in words 3/4).

## Run / build / test
- JS: consumed by `require`/import from the monorepo root by Node/Bun; no build step. Requires a running X server (`DISPLAY`) and a router (xbus-daemon or cool-intent-router). JS smoke test: `tests/test-xblob.js`.
- Python: requires `python-xlib` (`HAS_XLIB` degrades gracefully when absent). `XIntentServer` (`xintent.py`) runs a service over stdin (NNJSON frames, `\n\n`-separated) and the X11 display fd; its `__main__` block is a `test-service` demo registering a `ui.TextToSpeech` handler.
- Python test: `cool-tts/tests/test_tts.py` (exercises `XIntentXlibClient`/`XIntentServer` via the cool-tts shim).

## Dependencies
- Depends on: JS — `x11` npm package, Node `fs`/`http`/`os`, optional `../server-tools` Logger. Python — `python-xlib` (optional at import), stdlib only.
- Depended on by: JS — xbus-daemon, cool-blob-host, cool-http-bridge, cool-service-lighter, cool-intent-router, cool-bible, cool-xhtml-runtime, paperclip-intents, purple-monkey-intents, `send-intent.js`, `final-copy-pro.js`, `cool-tts-mock.js`, `tests/test-xblob.js`. Python — cool-tts (via `cool-tts/xintent.py` shim), xdg-portal-bridge/`xintent-portal-daemon.py`, cool-transcoder, `cool-tts/tests/test_tts.py`.

## Notes
- Ports/env vars: HTTP fallback port resolved by callers as `XINTENT_PORT || PORT || 12345`; `XBLOB_SOCKET_PATH` window property (else env) selects the local blob-host socket; `DISPLAY` drives Origin/User-Agent strings. Host detection: `XBLOB_HOSTNAME` (per-host selection-owner hostname override), `MATCHBOX_X_SERVER_LOCAL` / `SSH_CONNECTION` / `SSH_CLIENT` / `DISPLAY` (X-server-local inference).
- Multi-host XBLOB: the per-host `XBLOB_HOST_<hostname>` and `XBLOB_X_SERVER_LOCAL_BLOB_HOST` selection owners are now claimed by standalone `cool-blob-host` daemons (one per host over `ssh -X`) via `claimManagerSelection`, and `xbus-daemon` publishes the NUMA/host transfer-cost table as the `XBLOB_NUMA_TOPOLOGY` property on `routerWin`; `xintent.js` interns the multi-hop NUMA atoms (`XBLOB_HOST_CONNECT_V0`, `XBLOB_LINK_COST_V0`, `XBLOB_PEER_LINK_V0`, `XBLOB_QUERY_BLOB_V0`, `XBLOB_QUERY_BLOB_RESPONSE_V0`, `XBLOB_X11_FETCH_REQ_V0`, `XBLOB_NUMA_TOPOLOGY`, `XBLOB_X_SERVER_LOCAL_BLOB_HOST`) so clients can resolve which host's blob socket to use. See `polyfills.md` (cool-blob-host / multi-hop NUMA).
- `validateAndResolveChannel` in the JS frame layer only *logs* txId/channel invariant violations (does not throw); channel 0/omitted means "no channel" (fire-and-forget).
- fd-rights workaround: Node/Bun drop fds in HTTP, so over the unix socket an fd is encoded as a `/proc/<pid>/fd/<n>` file path; the Python socket GET path can collect real fds via `SCM_RIGHTS` (up to 16), but PUT sends file-path strings.
- Python `blob_read`/`blob_write` are unix-socket only (no HTTP GET fallback, unlike JS) and raise `RuntimeError` when no socket path is available.
- `xintent-frames.js` keeps mutable module state (`frameCtx`); a second `xintent.js` instance calling `setFrameContext` merges into the shared context.
- Stderr diagnostics keep the historical `[libxintent.py]` prefix from the C library on both JS and Python sides.
- `x11-promises/__pycache__/` holds compiled `.pyc` artifacts (CPython 3.11/3.13) — build output, not source.
