# xbus-daemon/xblob-topology.js

## Purpose
Maintains the session's NUMA-node / host transfer-cost table and publishes it as the UTF-8 JSON property `XBLOB_NUMA_TOPOLOGY` on the router window, so blob hosts can route multi-host DMA hop-by-hop along the lowest-cost path.

## Role in the architecture
The topology state behind the XBlob data plane's multi-hop routing. Standalone `cool-blob-host` daemons (one per host, over `ssh -X`) register with the busmaster (`XBLOB_HOST_CONNECT_V0`) and report probed link costs (`XBLOB_LINK_COST_V0`); this module is what `xbus-daemon/xblob.js` mutates in response to those frames, and the result is exposed as the `XBLOB_NUMA_TOPOLOGY` STRING property on `routerWin` (inspectable with `xprop`). Blob hosts consume it to pick hop-by-hop DMA paths at the declared costs (0 local socket, 10 ssh-socket via SSH ControlMaster, 1000 x11-property fallback); together with `xblob.js`'s blob-host registry it also backs the `XBLOB_QUERY_BLOB_V0` host lookup.

## Key exports / public API
- Cost constants: `COST_LOCAL_SOCKET = 0`, `COST_SSH_CONTROL_MASTER = 10`, `COST_X11_PROPERTY_FALLBACK = 1000`.
- `TRANSPORT_BY_CODE` — numeric code → transport name: `0 → 'local'`, `1 → 'ssh-socket'`, `2 → 'x11-property'`.
- `nodes` — `Map` of `hostWin → { hostWin, hostWinHex, hostName, socketPath, connectedAt }`.
- `edges` — `Map` of `` `${fromWin}->${toWin}` → { from, fromHex, to, toHex, cost, transport } ``.
- `registerNode(hostWin, info = {})` — upserts a node; merges `hostName`/`socketPath`, preserves the original `connectedAt`.
- `unregisterNode(hostWin)` — removes the node and every incident edge; returns whether anything was removed.
- `setLinkCost(fromWin, toWin, cost, transport = 'ssh-socket', bidirectional = true)` — sets a directed edge; a numeric transport is resolved through `TRANSPORT_BY_CODE` (unknown code falls back to `'x11-property'`); when bidirectional, the reverse edge is added with the same cost/transport.
- `toJSON()` — `{ costs: { local, sshControlMaster, x11PropertyFallback }, nodes: [...], edges: [...] }`.
- `publishTopologyProperty(X, routerWin, atoms)` — interns (and caches in `atoms`) the `XBLOB_NUMA_TOPOLOGY` atom and writes `JSON.stringify(toJSON())` as a type-8 STRING property on `routerWin`; logs a warning on failure.

## Behavior
In-memory only: all state lives in the two exported `Map`s and is never persisted. Every mutation path is followed by a `publishTopologyProperty` call from the caller (`xblob.js` handlers, `server.js` advertise), so the X property is the only external view of the table. The published JSON is what `cool-blob-host` reads to route DMA hop-by-hop; no direct peer-to-peer links across multiple hops are probed.

## Dependencies
- Imports: `server-tools` (`Logger`).
- Used by: `xbus-daemon/xblob.js` (`registerNode`, `unregisterNode`, `setLinkCost`, `publishTopologyProperty`, `TRANSPORT_BY_CODE`; also re-exported as `xblob.topology`), `xbus-daemon/server.js` (initial `publishTopologyProperty` during `advertiseRouterWindowAndSelections`).

## Notes
- `setLinkCost` is a no-op for missing or self-edges (`fromWin`/`toWin` falsy or equal); edge keys are strings, so the two directions of a link are separate entries.
- `unregisterNode` returns `true` when only incident edges were removed (the window was never registered as a node).
- The property is republished on every connect, disconnect, and link-cost change, so inspecting `XBLOB_NUMA_TOPOLOGY` with `xprop` always shows the current table.
