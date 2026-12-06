# cool-blob-host/index.js

## Purpose
Entry point of the standalone per-host XBlob data-plane daemon (run as `bun index.js` per its `matchbox.toml`). It opens this host's `XBLOB_HOST` service window, claims its ICCCM manager selections, starts the local Unix-socket blob HTTP server, registers with `xbus-daemon`, and dispatches the X11 control messages that drive multi-hop blob DMA.

## Role in the architecture
This is the data-plane half of the XBlob system (the control-plane directory is `xbus-daemon`). Each host runs one `cool-blob-host` instance. It advertises "this host has a blob host" on the X session bus and, following ICCCM §2.8 Manager Selection semantics, claims `XBLOB_HOST_${hostname}` always and — when it is the X-server-local instance — `XBLOB_X_SERVER_LOCAL_BLOB_HOST` (so clients can `XGetSelection()` their local host). It creates a 1x1 window (WM_NAME `XBLOB_HOST`) that carries `MATCHBOX_TOML` (`[XBlobHost] host="..."`), `_NET_WM_PID`, and the `XBLOB_SOCKET_PATH` property pointing at its local Unix socket (started by `xblob-server`).

On startup it connects to the router (`xintent.connectToRouter`, up to 10s) and sends `XBLOB_HOST_CONNECT_V0` so peer hosts can discover it. The `rawX` event pump then routes inbound `ClientMessage`s:
- `XBLOB_DESTRUCTOR_V0` → free the local cache entry via `xblob-globals.xblobDestructor`.
- `XBLOB_HOST_CONNECT_V0` → `handleIncomingHostConnect`: resolve the peer's local `ssh` PID, attempt an SSH ControlMaster fast-path forward (`ssh-mux`), and report the edge cost (`XBLOB_LINK_COST_V0`); on failure fall back to the X11 property transport and emit a `ui.Alert`.
- `XBLOB_PEER_LINK_V0` → `handlePeerLinkMessage`: record a reverse peer socket path in `peerSockets`.
- `XBLOB_X11_FETCH_REQ_V0` → `x11-prop-transport.handleX11FetchRequest` (serve a blob over chunked window properties), backed by a `lookupOrFetchBlob` closure that checks `hostBlobs` then `remote-fetch.fetchBlobFromRemoteHost`.

## Key exports / public API
- Script entry (no `module.exports`).
- Module-level constants: `COST_SSH_CONTROL_MASTER = 10`, `COST_X11_PROPERTY_FALLBACK = 1000`, `TRANSPORT_SSH_SOCKET = 1`, `TRANSPORT_X11_PROPERTY = 2`; `hasReplaceFlag` from `process.argv` (`--replace`).
- `xintent.init({ logger })` is invoked at module load, and `logger.setProjectName('cool-blob-host')`.
- `reportLinkCost(X, routerWin, blobHostWin, peerHostWin, cost, transportCode)` — sends an `XBLOB_LINK_COST_V0` frame `[blobHostWin, peerHostWin, cost, transportCode, 0]` (the trailing `0` marks the edge bidirectional).
- `handleIncomingHostConnect({ X, rawX, routerWin, blobHostWin, localSocketPath, localHostName, ev })` — reads the peer's advertised socket-path property and host-name atom, resolves the peer's local client PID, calls `setupControlMasterForward`, then either reports the fast path (cost 10 / `ssh-socket`), publishes a reverse peer socket (`XBLOB_PEER_SOCKET_PATH` + `XBLOB_PEER_LINK_V0`), or — only if the peer is genuinely behind an `ssh` process — reports the slow fallback (cost 1000 / `x11-property`) and fires `emitControlMasterFallbackAlert`.
- `handlePeerLinkMessage({ X, ev })` — reads the peer's reverse socket property and stores it in `peerSockets`.
- `startBlobHost()` — the boot sequence described above; wires SIGINT/SIGTERM to `teardownAllForwards()` + socket `cleanup()` + exit.

## Behavior
- Creates the X client (`x11.createClientWithPromises()`), a 1x1 window with `PropertyChange` mask, and sets `WM_NAME`/`MATCHBOX_TOML`/`_NET_WM_PID`.
- Socket path: `$XBLOB_SOCKET_PATH` or `os.tmpdir()/xblob-<hostname>-<pid>.sock`; published under the `XBLOB_SOCKET_PATH` atom.
- `fetchRemoteBlob(blobId, visitedHeader)` closure hands off to `remote-fetch.fetchBlobFromRemoteHost` and is injected into `createXBlobSocketServer` so a local cache miss on the HTTP socket triggers the multi-hop fetch.
- If `xbus-daemon` is not detected within the 10s window, the daemon degrades to standalone local mode (still serves the local socket, just not registered on the bus).

## Dependencies
- Imports: `fs`, `os`, `path`, `../x11-promises/x11-promises` (`createClientWithPromises`, `eventMask`), `../x11-promises/xintent` (init, `claimManagerSelection`, `connectToRouter`, `getLocalHostname`, `XClientMessage`, `parseXBlobDestructorFrame`, `atoms`), `../server-tools` (`Logger`), `./xblob-globals` (`logger`, `hostBlobs`, `peerSockets`, `xblobDestructor`), `./xblob-server` (`createXBlobSocketServer`), `./xres-pid` (`queryLocalClientPid`), `./ssh-mux` (`isSshProcess`, `setupControlMasterForward`, `teardownForward`, `teardownAllForwards`), `./x11-prop-transport` (`handleX11FetchRequest`), `./remote-fetch` (`fetchBlobFromRemoteHost`), `./alert` (`emitControlMasterFallbackAlert`).
- Used by: nothing (top-level entry; launched as `bun index.js` by `cool-service-lighter/daemon-launcher` via the `blob-host` provider, and by the `tests/` harnesses). Listed in the `modules` sync manifest (line 76).

## Notes
- `_NET_WM_PID` is written as a 4-byte LE CARDINAL on the window.
- The `XBLOB_HOST_CONNECT_V0` registration frame sent to the router is `[blobHostWin, blobHostWin, xblobSocketPathAtom, hostNameAtom]` — data.l[1]/l[2] are the sender/host window, l[3] the socket-path atom, l[4] the interned hostname atom.
- The ControlMaster fallback alert is deliberately gated on `localPid && isSshProcess(localPid)` so non-ssh peers (e.g. same-host X clients) do not trigger the slow-path warning.
