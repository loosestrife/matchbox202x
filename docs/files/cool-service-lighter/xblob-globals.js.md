# cool-service-lighter/xblob-globals.js

## Purpose
Shared mutable state and id/lifecycle helpers for the XBLOB host: the in-memory blob registry, the soft-link map, blob-id parsing/formatting, blob-id allocation over the bus, and blob destruction (FD/file cleanup + bus unlink).

## Role in the architecture
This is the single source of truth for "which blobs does this host currently own." Both `xblob-host.js` (the X11-facing host: pick-file, broadcast, destructor) and `xblob-server.js` (the HTTP-facing socket server and its routes) import from here, so the X11 and HTTP surfaces operate on the same `hostBlobs` map. It also implements the bus-side allocation handshake (`XBLOB_CREATE_V0` → `XBLOB_CREATE_RESPONSE_V0`) that mints a real bus blob id, with a local fallback counter.

## Key exports / API
- `logger` — the shared `Logger` (module `xblob-host`).
- `softLinks` — `{ [blobId]: diskPath }` map of "soft links" (blobs backed by a host file the host will write back on broadcast).
- `hostBlobs` — `Map` of every in-memory XBlob, keyed by numeric id, decimal string, and `0x`-hex string. Value shape (documented in-file): `openedFd?`, `data` (null when `openedFd` set), `type` (MIME), `xblobType` (`Blob`/`File`/`BufferedReadableStream`/`ReadableStream`/`MediaStream`), `_dataType` (`file-path`/`fd-rights`/`text`/`base64`/`json`/...), `contentEncoding`, `name?`, `size?`, `url?`, `storagePath?`, `headers?`, plus runtime-only `streamCompletedPromise`/`pipeWriteFd`.
- `parseBlobId(str)` — number, or string → hex (`0x…`) or decimal int, else `null`.
- `toHexBlobId(id)` — id → `0x<hex>` string (passthrough if unparseable).
- `allocateHostBlobId(blobData, initialHardLinker, X, lighterWin)` — async. Interns a MIME-type atom, then posts `XBLOB_CREATE_V0` `[lighterWin, cookie, typeAtom, initialHardLinker]` to the router and waits (5s) for a matching `XBLOB_CREATE_RESPONSE_V0` (matched on cookie) → returns `responseEv.data[1]` (the bus-minted id). Falls back to a local `nextHostBlobSlot++` counter if no X/router or the round-trip fails.
- `xblobDestructor(message, X, lighterWin)` — async. Removes the blob from `softLinks` and `hostBlobs` (all key spellings); if the blob object is no longer referenced, awaits `streamCompletedPromise`, closes `pipeWriteFd`/`openedFd`, unlinks `storagePath`, and posts `XBlobSoftUnlink` to the router.

## Dependencies
- Imports: `crypto` (random cookie), `fs`, `../x11-promises/xintent` (`atoms`, `buildClientMessageBuffer`, `XBlobSoftUnlink`, `routerWin`), `../server-tools` (`Logger`).
- Used by: `cool-service-lighter/xblob-host.js` (`logger`, `softLinks`, `hostBlobs`, `xblobDestructor`) and `cool-service-lighter/xblob-server.js` (`logger`, `hostBlobs`, `parseBlobId`, `toHexBlobId`, `allocateHostBlobId`). Listed in the `modules` sync manifest (line 71).

## Notes
- Because both the X11 host and the HTTP server share these exact objects, a blob created via PUT and later referenced by an X11 `XBLOB_BROADCAST_V0`/`XBLOB_DESTRUCTOR_V0` frame resolves to the same entry — this is the "natted" blob host from AGENTS.md (blobs only travel in message blob fields, the host does the real file work).
- `allocateHostBusBlobId`'s response match is `ev.data[2] === cookie` and returns `ev.data[1]`; the local fallback ids start at 1 and are not known to the bus, so cross-host fetches rely on the bus-minted ids.
- Destructor is defensive: it only frees OS resources (FDs, temp storage) once the blob object is no longer referenced by any remaining key, so NAT aliases keep a blob alive until all aliases are destroyed.
