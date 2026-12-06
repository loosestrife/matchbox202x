# cool-blob-host/remote-fetch.js

## Purpose
NUMA-node / host transfer-cost routing and multi-hop blob DMA. On a local cache miss it locates which hosts have the blob, computes the cheapest hop-by-hop path over the NUMA transfer-cost table, and pulls the bytes from the next hop via the fast peer-socket path or the slow X11 property fallback.

## Role in the architecture
This is the routing brain of the data plane. `xbus-daemon` publishes a **NUMA-node / host transfer-cost table** as the UTF-8 JSON property `XBLOB_NUMA_TOPOLOGY` on `routerWin` (inspectable with `xprop`); each node has a `hostWin`/`hostName`/`socketPath`, and each edge has `from`/`to`/`cost`/`transport`. When a blob is not in `hostBlobs`, this module:
1. Broadcasts `XBLOB_QUERY_BLOB_V0` to the router and collects `XBLOB_QUERY_BLOB_RESPONSE_V0` host-window answers (who has a copy).
2. Reads `XBLOB_NUMA_TOPOLOGY`.
3. Runs Dijkstra (`findCheapestPath`) over the edge table, excluding already-visited nodes (cycle guard) and always offering an implicit `x11-property` fallback edge (cost 1000) to every candidate target.
4. Fetches from the next hop: `ssh-socket`/`local` transport → `GET /blobs/<hex>` over the peer's Unix socket (an `X-XBlob-Visited` header carries the visited set); otherwise the slow path via `x11-prop-transport.fetchBlobViaX11Property` plus a `ui.Alert`.
5. Caches the result in `hostBlobs` (three key spellings) and announces itself as a host with `XBlobAnnounceHost`.

DMA is hop-by-hop along the lowest-cost path (e.g. `user-server` → `user-desktop` → `user-laptop`); direct peer-to-peer links across multiple hops are not probed.

## Key exports / public API
- `readNumaTopology(X, routerWin)` — reads and `JSON.parse`s the `XBLOB_NUMA_TOPOLOGY` property from `routerWin`; returns `{ nodes, edges }` (empty arrays on absence/error).
- `queryBlobHosts(X, routerWin, blobHostWin, blobId)` — sends `XBLOB_QUERY_BLOB_V0` (data `[blobHostWin, blobId, cookie]`) and waits up to 5s for `XBLOB_QUERY_BLOB_RESPONSE_V0` matching the cookie; returns the responding host windows (`data[3]`, `data[4]`).
- `findCheapestPath(fromWin, targetWins, topology, visitedSet)` — Dijkstra. Returns `{ nextHop, targetHost, transport, totalCost, path }` (the `transport` reported is the **first-hop** transport) or `null` when no target is reachable.
- `fetchBlobFromRemoteHost({ X, rawX, routerWin, blobHostWin, blobId, visitedHeader })` — the main entry; returns the blob object or `null`.
- Internals: `httpFetchBlobFromPeerSocket(sockPath, hexBlobId, visitedHeader)` (HTTP `GET /blobs/<hex>` over the Unix socket, 15s timeout, resolves the parsed blob and materializes a peer `_dataType === 'file-path'` result by reading the file if accessible).

## Behavior
- `visitedHeader` is a comma-separated list of hex window IDs; it is parsed into a `Set`, the caller's own `blobHostWin` is added, and the extended set is forwarded to the next hop as the new `X-XBlob-Visited` header — this is what prevents fetch loops across a ring of hosts.
- The fast-path peer socket is resolved as `peerSockets.get(nextHop)` (a registered ControlMaster forward) falling back to `topology.nodes[].socketPath` if it exists on disk; if the socket is missing or the GET fails, it degrades to the slow path.
- Slow path: logs a warning, fires `emitControlMasterFallbackAlert` (deduped per host in `alert.js`), then `fetchBlobViaX11Property({ providerHostWin: route.nextHop, ... })`.
- A successful fetch stores the blob under `blobId`, its hex form, and `String(blobId)` in `hostBlobs`, then `XBlobAnnounceHost(X, routerWin, blobHostWin, blobId, blobHostWin)`.

## Dependencies
- Imports: `crypto` (query cookie), `fs`, `http` (peer-socket GET), `../x11-promises/xintent` (`atoms`, `buildClientMessageBuffer`, `XBlobAnnounceHost`), `./xblob-globals` (`logger`, `hostBlobs`, `peerSockets`, `toHexBlobId`), `./x11-prop-transport` (`fetchBlobViaX11Property`), `./alert` (`emitControlMasterFallbackAlert`).
- Used by: `./index.js` — `fetchBlobFromRemoteHost` is wrapped in the `fetchRemoteBlob` closure passed to `createXBlobSocketServer` and to the `XBLOB_X11_FETCH_REQ_V0` `lookupOrFetchBlob` handler. Listed in the `modules` sync manifest (line 82).

## Notes
- `COST_X11_PROPERTY_FALLBACK = 1000` is the implicit fallback edge cost; it is also the logged slow-path cost.
- The query uses a 4-byte random cookie (LE u32) matched against `data[2]` of the response, with a 5s `seekResponsePacket` timeout, so stray responses are ignored.
- `findCheapestPath` rebuilds the adjacency list from `topology.edges` on every call and adds the fallback edge per target, so it is safe to call with a shared/immutable topology snapshot.
