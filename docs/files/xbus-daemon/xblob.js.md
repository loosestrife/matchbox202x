# xbus-daemon/xblob.js

## Purpose
The XBlob message surface for xbus-daemon: implements all `XBLOB_*_V0` ClientMessage handlers (create, grant, unlink, transfer, broadcast, stream-closed, soft-link, host announce/drop/connect) and re-exports the blob store operations from `./xblob-ops`.

## Role in the architecture
The busmaster's XBlob subsystem — the reference-counted blob registry that backs File/Blob/BufferedReadableStream across the X session. It owns the `connectedHosts` map (secondary/remote hosts), the create-response protocol, and the "corking" mechanism that defers blob notifications for a window while its XHTML card is being live-migrated.

## Key exports / API
- Handler objects (`parse`/`securityContext`/`accept`), each dispatched by `server.js`:
  - `handleXBlobCreateV0` — creates the blob (`ops.xblobCreate`), replies with a hand-built 32-byte `XBLOB_CREATE_RESPONSE_V0` ClientMessage `[33, 32, senderWin, atom, routerWin, blobId, cookie]`.
  - `handleXBlobGrantV0` / `handleXBlobUnlinkV0` / `handleXBlobTransferV0` — link management; grant/transfer authorization is expressed in `securityContext` via `gc.sameClient` over the blob's links.
  - `handleXBlobSoftLinkV0` / `handleXBlobSoftUnlinkV0` — soft references; soft-unlink also triggers `gc.checkForDeletion`.
  - `handleXBlobBroadcastV0` — re-broadcasts a version bump to all links+softLinks (skipping sender and router); corked windows queue the message instead.
  - `handleXBlobStreamClosedV0` — records the final size (32-bit low/high pair) on the registry entry and re-broadcasts `XBLOB_STREAM_CLOSED_V0`.
  - `handleXBlobAnnounceHostV0` / `handleXBlobDropHostV0` — maintain `regEntry.hosts`.
  - `handleXBlobHostConnectV0` — registers a secondary host in `connectedHosts` (resolves `hostName` from `windowRegistry[senderWin].XBlobHost.host` or `hostNameAtom`; `socketPath` from the `socketPathAtom` property on `hostWin`).
- `corkWindowBlobEvents(win)` / `uncorkAndFlushWindowBlobEvents(oldWin, newWin)` — queue/flush `XBLOB_BROADCAST_V0`/`XBLOB_STREAM_CLOSED_V0` around a migration.
- Re-exports from `./xblob-ops`: `xblobRegistry`, `xblobCreate`, `implicitXBlobGrant`, `implicitXBlobTransfer`, `xblobUnlink`, `xblobUnlinkWindow`, `migrateWindowBlobs`, `linkBlobAlias`; plus `connectedHosts`.

## Dependencies
- Imports:
  - `x11-promises/xintent.js`,
  - `server-tools` (`Logger`),
  - `./index` (X connection),
  - `./xblob-gc.js` (`gc`),
  - `./xblob-ops.js` (`ops`),
  - lazy `./xintent-registry` (`windowRegistry`) inside `handleXBlobHostConnectV0.accept`.
- Used by: `xbus-daemon/server.js` (dispatch table), `xbus-daemon/xintent-router.js` (blob migration/NAT during live-migrate), `tests/test-xblob.js`.

## Notes
- The create response bypasses the normal `XClientMessage` helper and writes a raw 32-byte buffer via `X.SendEvent` — the offsets are load-bearing (blobId at 16, cookie at 20).
- Blob IDs are opaque small integers minted by `xblob-ops` (starting at `0x100`), not XIDs.
- Per the monorepo rule, XBlobs are NATted at bridges and in the runtime for migrated XHtml cards, so they only travel in the blob fields of messages (`payloadBlob`/`dataBlob`) — this module's `implicitXBlobTransfer`/`migrateWindowBlobs` are what keep those blob fields valid across a migration.
