# cool-blob-host/xblob-globals.js

## Purpose
Shared mutable state and id/lifecycle helpers for the standalone XBLOB host: the in-memory blob registry (`hostBlobs`), the peer-socket map (`peerSockets`), blob-id parsing/formatting, blob-id allocation over the bus, and blob destruction (FD/file cleanup + bus unlink).

## Role in the architecture
This is the single source of truth for "which blobs does this host currently own." Both the X11-facing daemon (`index.js` — destructor, peer links, NUMA fetch) and the HTTP-facing socket server (`xblob-server.js` and its routes) import from here, so the X11 and HTTP surfaces operate on the same `hostBlobs` map. `peerSockets` (peer host window → direct local Unix socket path, e.g. an SSH ControlMaster `-L`/`-R` forward) is shared with `ssh-mux.js` (writer) and `remote-fetch.js` (reader), which is what makes the fast-path hop-by-hop fetch possible. It also implements the bus-side allocation handshake (`XBLOB_CREATE_V0` → `XBLOB_CREATE_RESPONSE_V0`) that mints a real bus blob id, with a local fallback counter.

## Key exports / public API
- `logger` — the shared `Logger` (module `cool-blob-host`).
- `hostBlobs` — `Map` of every in-memory XBlob, keyed by numeric id, decimal string, and `0x`-hex string. Value shape (documented in-file): `openedFd?`, `data` (null when `openedFd` set), `type` (MIME), `xblobType` (`Blob`/`File`/`BufferedReadableStream`/`ReadableStream`/`MediaStream`), `_dataType` (`file-path`/`fd-rights`/`text`/`base64`/`json`/...), `contentEncoding`, `name?`, `size?`, `url?`, `storagePath?`, `headers?`, plus runtime-only `streamCompletedPromise`/`pipeWriteFd`.
- `peerSockets` — `Map<peerHostWin, localUnixSockPath>` of peer host windows to direct local Unix socket paths (the SSH ControlMaster `-L` forward registered by `ssh-mux.js`, or a reverse peer socket published via `XBLOB_PEER_LINK_V0` and recorded by `index.js`).
- `parseBlobId(str)` — number, or string → hex (`0x…`) or decimal int, else `null`.
- `toHexBlobId(id)` — id → `0x<hex>` string (passthrough if unparseable).
- `allocateHostBlobId(blobData, initialHardLinker, X, blobHostWin)` — async. Interns a MIME-type atom, then posts `XBLOB_CREATE_V0` `[blobHostWin, cookie, typeAtom, initialHardLinker]` to the router and waits (5s) for a matching `XBLOB_CREATE_RESPONSE_V0` (matched on cookie) → returns `responseEv.data[1]` (the bus-minted id). Falls back to a local `nextHostBlobSlot++` counter if no X/router or the round-trip fails.
- `xblobDestructor(message, X, blobHostWin)` — async. Removes the blob from `hostBlobs` (all key spellings); if the blob object is no longer referenced, awaits `streamCompletedPromise`, closes `pipeWriteFd`/`openedFd`, unlinks `storagePath`, and posts `XBlobSoftUnlink` to the router.

## Behavior
- Because both the X11 daemon and the HTTP server share these exact objects, a blob created via PUT and later referenced by an X11 `XBLOB_BROADCAST_V0`/`XBLOB_DESTRUCTOR_V0` frame resolves to the same entry — this is the "natted" blob host from AGENTS.md (blobs only travel in message blob fields, the host does the real file work).
- Destructor is defensive: it only frees OS resources (FDs, temp storage) once the blob object is no longer referenced by any remaining key, so NAT aliases keep a blob alive until all aliases are destroyed.

## Dependencies
- Imports: `crypto` (random cookie), `fs`, `../x11-promises/xintent` (`atoms`, `buildClientMessageBuffer`, `XBlobSoftUnlink`, `routerWin`), `../server-tools` (`Logger`).
- Used by: `cool-blob-host/index.js` (`logger`, `hostBlobs`, `peerSockets`, `xblobDestructor`), `cool-blob-host/xblob-server.js` (`logger`, `hostBlobs`, `parseBlobId`, `toHexBlobId`, `allocateHostBlobId`), `cool-blob-host/ssh-mux.js` (`logger`, `peerSockets`), `cool-blob-host/remote-fetch.js` (`logger`, `hostBlobs`, `peerSockets`, `toHexBlobId`). Listed in the `modules` sync manifest (line 77).

## Notes
- The lighter's old `softLinks` map was dropped in the move: cool-blob-host has no broadcast soft-link writeback, and `peerSockets` is the new shared state. The Logger module name changed from `xblob-host` to `cool-blob-host`.
- `allocateHostBlobId`'s response match is `ev.data[2] === cookie` and returns `ev.data[1]`; the local fallback ids start at 1 and are not known to the bus, so cross-host fetches rely on the bus-minted ids.
- The destructor no longer touches a soft-link map; `XBlobSoftUnlink` is posted to the router for the bus-side soft-link bookkeeping.
