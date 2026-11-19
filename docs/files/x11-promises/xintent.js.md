# x11-promises/xintent.js

## Purpose
The main JS XIntent client library. It combines router discovery, client-window creation, the XBLOB V0 control plane (grant/unlink/soft-link/announce/drop-host/transfer/broadcast/stream-closed), the XBLOB data plane (create/read/write over socket-first, HTTP-fallback transport), and the XChannel JSON-frame send/parse API from `xintent-frames.js` into one module.

## Role in the architecture
This is the JS home of the shared library that every Node/Bun component in the monorepo links against: `xbus-daemon` (router, xchannel, xblob host, xaudio), `cool-http-bridge`, `cool-service-lighter`, `cool-intent-router`, `cool-bible`, `cool-xhtml-runtime`, plus CLI scripts (`send-intent.js`, `final-copy-pro.js`, `cool-tts-mock.js`) and `tests/test-xblob.js`. It also wires the frame context (`setFrameContext`) used by `xintent-frames.js`.

## Key exports / API
- Setup: `init({ logger })` (inject logger; falls back to `server-tools` `Logger` or a console logger); shared mutable `atoms` object — `REQUIRED_ATOMS` (`XCHANNEL`, `XINTENT`, `XINTENT_INTENT_V0`) must exist on the server, plus `PROTOCOL_ATOMS` (`WM_NAME`/`WM_CLASS`/`_NET_WM_PID`/`CARDINAL`, all `XBLOB_*_V0`, `XAUDIO_*_V0`, `XHTML_*_V0`, `MATCHBOX_TOML`, `AGGREGATE_TOML`, `SERVICE_MANIFEST_TOML`, `SESSION_SPEAKERS`, `XBLOB_SOCKET_PATH`, `message/http`); `module.exports.routerWin` (discovered router window, or `undefined`).
- Router discovery: `connectToRouter(X, root, timeoutMs=0)` (interns atoms, attaches watcher, waits); `waitForRouterWin(X, root, timeoutMs)`; `getValidRouterWin(X, root)` (5000 ms). Candidate is the selection owner of `XCHANNEL` (preferred) then `XINTENT`, validated by `WM_NAME` ∈ {`XCHANNEL_BUSMASTER`, `XINTENT_ROUTER`}. A persistent root watcher re-resolves on `PropertyNotify` for `XINTENT`/`XCHANNEL` and clears `routerWin` on router `DestroyNotify`; discovery uses a 250 ms poll plus timeout.
- `createClientWindow(X, root, name="xintent-client")`: `AllocID` + 1×1 `CreateWindow` with `PropertyChange` mask, `_NET_WM_PID` and `WM_CLASS` set.
- XBLOB data plane: `XBlobCreate(X, routerWin, senderWin, blobData, timeoutMs=5000)` (PUT via host socket if `XBLOB_SOCKET_PATH` property/env exists, else HTTP on `XINTENT_PORT`/`PORT`/12345, returns blobId); `XBlobWrite(X, routerWin, senderWin, blobId, blobData, host, version)` (socket-first PUT, HTTP fallback; merges `version` into object data); `XBlobRead(X, routerWin, blobId, host, version, clientWin=0, appId="xintent", { receiveFd, acceptReadableStream|acceptBufferedReadableStream })` (socket-first GET, HTTP fallback; file-path/fd hydration, fd-rights or buffered-stream delivery via `applyReceiveFdOption`).
- XBLOB/XHTML control plane (all via `XClientMessage`): `XBlobGrant`, `XBlobUnlink`, `XBlobSoftLink`, `XBlobSoftUnlink`, `XBlobAnnounceHost`, `XBlobDropHost`, `XBlobTransfer`, `XBlobBroadcast` (targetWin = `routerWin || senderWin`), `XBlobStreamClosed` (64-bit size split low/high), `XHtmlCorkWindow`, `XHtmlMigrateWindow`.
- Re-exports from `./xintent-frames`: `SYN`, `FIN`, `SYN_FIN`, `widString`, `frameType`, `frameDesc`, `parseJsonFrame`, `parseXIntentIntentV0`, `parseXIntentEventV0` (aliased to `parseXIntentIntentV0`), `parseXBlobBroadcastFrame`, `parseXBlobDestructorFrame`, `parseXBlobStreamClosedFrame`, `buildClientMessageBuffer`, `XClientMessage`, `sendXChannelJsonFrame`, `sendXIntentIntentV0`, `sendXIntentEventV0`, `sendXAudioPlayV0`, `sendXAudioPlayResponseV0`, `sendXAudioControlV0`.
- Re-exports from `./xintent-at-rest`: `formatXBlobAtRest`, `parseXBlobAtRest`; from `./xintent-blob-http`: `getXBlobSocketPath`.
- Also exports `x11` (the `x11-promises` module) and `atoms`.

## Dependencies
- Imports: Node `fs`, `os`; `./x11-promises`; `./xintent-at-rest`; `./xintent-blob-http`; `./xintent-frames`; optional `../server-tools` (`Logger`, wrapped in try/catch).
- Used by: `xbus-daemon/*`, `cool-http-bridge/index.js`, `cool-service-lighter/index.js` and `routes/put.js`, `cool-intent-router/index.js`, `cool-bible/index.js`, `cool-xhtml-runtime/index.js`, `send-intent.js`, `final-copy-pro.js`, `cool-tts-mock.js`, `tests/test-xblob.js`.

## Notes
- Host resolution for blob ops: numeric `host` wins; else selection owner of `XBLOB_HOST_<os.hostname()>`; else `routerWin` (reads use `resolveXBlobHostWin`; writes also try `senderWin`).
- `XBlobRead` throws `XBlobRead: blob <hex> not found on XBlob host` when both socket and HTTP lookups fail.
- `hydrateBlobFileData` reads `data` strings that are `/proc/...` paths or existing files, and non-negative `data` numbers (fds, closed afterwards), marking `_dataType: "binary"` and `contentEncoding: "identity"`; `applyReceiveFdOption` may instead open the path as an fd with `contentEncoding: "fd-rights"`.
