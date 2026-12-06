# xbus-daemon/xblob.js

## Purpose
The XBlob message surface for xbus-daemon: implements all `XBLOB_*_V0` ClientMessage handlers (create, grant, unlink, transfer, broadcast, stream-closed, soft-link, host announce/drop/connect, link-cost, query-blob), drives the session NUMA/host transfer-cost table, and re-exports the blob store operations from `./xblob-ops`.

## Role in the architecture
The busmaster's XBlob subsystem — the reference-counted blob registry that backs File/Blob/BufferedReadableStream across the X session. It owns the `connectedHosts` map (secondary/remote hosts), the create-response protocol, and the "corking" mechanism that defers blob notifications for a window while its XHTML card is being live-migrated. It is also the busmaster-side registry that standalone `cool-blob-host` daemons (one per host, over `ssh -X`) register with and query: host connect/link-cost frames mutate the `xblob-topology.js` table, and blob-location queries are answered from the registry's per-blob `hosts` list.

## Key exports / API
- Handler objects (`parse`/`securityContext`/`accept`), each dispatched by `server.js`:
  - `handleXBlobCreateV0` — creates the blob (`ops.xblobCreate`), replies with a hand-built 32-byte `XBLOB_CREATE_RESPONSE_V0` ClientMessage `[33, 32, senderWin, atom, routerWin, blobId, cookie]`.
  - `handleXBlobGrantV0` / `handleXBlobUnlinkV0` / `handleXBlobTransferV0` — link management; grant/transfer authorization is expressed in `securityContext` via `gc.sameClient` over the blob's links.
  - `handleXBlobSoftLinkV0` / `handleXBlobSoftUnlinkV0` — soft references; soft-unlink also triggers `gc.checkForDeletion`.
  - `handleXBlobBroadcastV0` — re-broadcasts a version bump to all links+softLinks (skipping sender and router); corked windows queue the message instead.
  - `handleXBlobStreamClosedV0` — records the final size (32-bit low/high pair) on the registry entry and re-broadcasts `XBLOB_STREAM_CLOSED_V0`.
  - `handleXBlobAnnounceHostV0` / `handleXBlobDropHostV0` — maintain `regEntry.hosts`.
  - `handleXBlobHostConnectV0` — registers a secondary host in `connectedHosts` (resolves `hostName` from `windowRegistry[senderWin].XBlobHost.host` or `hostNameAtom`; `socketPath` from the `socketPathAtom` property on `hostWin`); then registers the host as a node in `xblob-topology`, republishes `XBLOB_NUMA_TOPOLOGY`, and forwards the `XBLOB_HOST_CONNECT_V0` ClientMessage to the master blob host (owner of the `XBLOB_X_SERVER_LOCAL_BLOB_HOST` selection) so the master can probe the SSH ControlMaster and report the link cost.
  - `handleXBlobLinkCostV0` — receives `[senderWin, peerHostWin, cost, transportCode, flags]` from a blob host; calls `topology.setLinkCost` (flags bit 0 = unidirectional, else bidirectional) and republishes `XBLOB_NUMA_TOPOLOGY`.
  - `handleXBlobQueryBlobV0` — blob-location lookup: replies with a hand-built 32-byte `XBLOB_QUERY_BLOB_RESPONSE_V0` ClientMessage `[33, 32, senderWin, atom, routerWin, blobId, cookie, hosts[0], hosts[1]]` carrying up to two hosts from `xblobRegistry[blobId].hosts` (zeros when the blob is unknown).
- `unregisterHost(win)` — removes `win` from `connectedHosts` and the topology `nodes`, republishes `XBLOB_NUMA_TOPOLOGY` if anything changed; called by `server.js` on `DestroyNotify`.
- `corkWindowBlobEvents(win)` / `uncorkAndFlushWindowBlobEvents(oldWin, newWin)` — queue/flush `XBLOB_BROADCAST_V0`/`XBLOB_STREAM_CLOSED_V0` around a migration.
- Re-exports from `./xblob-ops`: `xblobRegistry`, `xblobCreate`, `implicitXBlobGrant`, `implicitXBlobTransfer`, `xblobUnlink`, `xblobUnlinkWindow`, `migrateWindowBlobs`, `linkBlobAlias`; plus `connectedHosts` and the `topology` module (`./xblob-topology`).

## Dependencies
- Imports:
  - `x11-promises/xintent.js`,
  - `server-tools` (`Logger`),
  - `./index` (X connection),
  - `./xblob-gc.js` (`gc`),
  - `./xblob-ops.js` (`ops`),
  - `./xblob-topology.js` (`topology` — NUMA/host transfer-cost table),
  - lazy `./xintent-registry` (`windowRegistry`) inside `handleXBlobHostConnectV0.accept`.
- Used by: `xbus-daemon/server.js` (dispatch table), `xbus-daemon/xintent-router.js` (blob migration/NAT during live-migrate), `tests/test-xblob.js`.

## Notes
- The create and query-blob responses bypass the normal `XClientMessage` helper and write raw 32-byte buffers via `X.SendEvent` — the offsets are load-bearing (blobId at 16, cookie at 20; query-blob adds hosts[0] at 24, hosts[1] at 28).
- `handleXBlobHostConnectV0.accept` is the only blob handler that forwards a frame onward: it re-sends `XBLOB_HOST_CONNECT_V0` to the `XBLOB_X_SERVER_LOCAL_BLOB_HOST` owner so the master blob host can probe ControlMaster, guarded against self/loop delivery.
- Blob IDs are opaque small integers minted by `xblob-ops` (starting at `0x100`), not XIDs.
- Per the monorepo rule, XBlobs are NATted at bridges and in the runtime for migrated XHtml cards, so they only travel in the blob fields of messages (`payloadBlob`/`dataBlob`) — this module's `implicitXBlobTransfer`/`migrateWindowBlobs` are what keep those blob fields valid across a migration.
