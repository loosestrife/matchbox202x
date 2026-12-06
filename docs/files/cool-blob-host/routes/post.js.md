# cool-blob-host/routes/post.js

## Purpose
The POST route handler for the XBLOB HTTP-over-Unix-socket server. It handles blob broadcast requests and delegates all other POSTs (blob creation) to the PUT handler.

## Role in the architecture
Second of the three route modules mounted by `xblob-server.js`. It is the HTTP trigger for the XBLOB broadcast path: instead of the bus delivering an `XBLOB_BROADCAST_V0` frame, a client can POST to the socket to ask the host to broadcast a blob to another host/version. Everything else that arrives as a POST is treated as "create a blob" and routed through `handlePut`, so POST and PUT share the same creation logic.

## Key exports / public API
- `handlePost(req, res, ctx)` — exported handler. `ctx` includes `{url, pathParts, parseBlobId, toHexBlobId, xintent, X, blobHostWin, handlePut}` (xblob-server injects `ctx.handlePut`).
  - Broadcast branch — fires when the path ends in `/broadcast` or contains `XBlobBroadcast` (covers `POST /blobs/<id>/broadcast`, `POST /xblob/<id>/broadcast`, `POST /xblob/XBlobBroadcast`):
    - Reads the body (JSON) if present.
    - Resolves `targetBlob` from, in order: path segment before `/broadcast`, `payload.blobId`, `payload.blob`, `?blobId=`, `?blob=`. 400 if none parse.
    - `host`/`version` from `payload` or query (`host` falls back to `blobHostWin`).
    - Calls `xintent.XBlobBroadcast(X, xintent.routerWin, blobHostWin, targetBlob, host, version)` when `X`/`blobHostWin` present.
    - Responds `200 {status:'ok', blobId:<hex>, blob:<hex>}` with `X-Blob-Id` and `Accept-Encoding: identity, base64, fd-rights, file-path`.
  - Fallback branch — any other POST → `handlePut(req, res)` (creation semantics identical to PUT).
- 500 JSON error on any throw.

## Behavior
- Broadcast is the HTTP analogue of the bus `XBLOB_BROADCAST_V0` ClientMessage: both end in `xintent.XBlobBroadcast`, which posts the frame to the router for cross-host delivery (this is the "packet follows the trail of channels across bridges" XCHANNEL idea).
- The `handlePut` delegate is passed in as `ctx.handlePut = () => handlePut(req, res, ctx)` by `xblob-server.js`; this module does not import `put.js` directly, keeping the two route files decoupled.
- The response `blob` field echoes the hex id (not a URL); clients typically use the `Location` header from the original create/PUT to fetch, so broadcast is fire-and-confirm.

## Dependencies
- Imports: none (all dependencies injected via `ctx`).
- Used by: `cool-blob-host/xblob-server.js` (the `POST` branch; the server sets `ctx.handlePut` before calling). Listed in the `modules` sync manifest (line 84).

## Notes
- The `lighterWin` parameter of the lighter's version was renamed `blobHostWin` in the move to cool-blob-host; the broadcast call site is `xintent.XBlobBroadcast(X, xintent.routerWin, blobHostWin, targetBlob, host, version)`.
