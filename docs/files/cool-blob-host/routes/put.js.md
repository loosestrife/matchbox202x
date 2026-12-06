# cool-blob-host/routes/put.js

## Purpose
The PUT route handler for the XBLOB HTTP-over-Unix-socket server. It is the creation/write side of the XBLOB protocol: it ingests a new blob (or appends to an existing stream), stores it in the host blob registry with the right `xblobType`/encoding, and returns the blob's id + `Location`.

## Role in the architecture
First of the three route modules mounted by `xblob-server.js`, and the one `routes/post.js` delegates to for creation. It is where raw HTTP bodies become first-class XBLOBs on the bus: it decides whether the payload is `fd-rights`/`file-path` (zero-copy file), a `BufferedReadableStream` (pool a live pipe to disk), a `ReadableStream`/`MediaStream` (attach or create a pipe), or an in-memory buffer, then registers the blob under every id spelling so GET can find it. This is the "XBLOB so you can ctrl-C the video and ctrl-V it into the terminal" ingestion path.

## Key exports / public API
- `handlePut(req, res, ctx)` — exported; buffers the body then `processPutPayload`. `ctx = {pathParts, hostBlobs, parseBlobId, toHexBlobId, allocateHostBlobId, xintent, X, blobHostWin, logger}`.
- `processPutPayload(req, res, body, ctx)` — main logic:
  - `parseIncomingPutBody` — JSON, else `xintent.parseXBlobAtRest` if the body looks like raw headers, else `{data: body}`.
  - `applyPutEncodingAndHeaders` — derives `_dataType`/`contentEncoding` from `Content-Encoding`/`Content-Transfer-Encoding` (`fd-rights`, `file-path`, `base64`) and copies `type`/`xblobType` from `Content-Type`/`X-XBlob-Type`.
  - Sender validation: `resolveRequestSenderWin` (from `X-Sender-Win` header, else the last path segment of `Origin`). A create request with neither a valid sender window nor a target id → `403`.
  - `aliasOf` (NAT alias): if the body carries `aliasOf`, map a new id → the existing blob (hostBlobs NAT), respond `201`.
  - Existing-target append: if a target id is present and it is a host-managed pipe, `appendToHostManagedPipe` writes the chunk / closes the write-end on `eof`/`close`, respond `200`.
  - Otherwise allocate (`targetBlob || allocateHostBlobId(...)`), honor a socket-received fd (`req.socket.receivedFd` → fd-rights), then:
    - `attachOpenedFdIfFileSource` — for file-backed sources: `attachBufferedReadableStreamPool` (pool the pipe into `/tmp/xintent_blobs/...`, set `streamCompletedPromise`, notify `XBLOB_STREAM_CLOSED_V0` on finish) or `attachReadableStreamPipe` (live pipe, `isPipe`).
    - `attachHostManagedPipeIfReadableStream` — for `ReadableStream` with no fd, creates an OS pipe (`bun:ffi` → libc `pipe(2)`), seeds any initial data, exposes `pipeWriteFd`.
  - Registers in `hostBlobs` under numeric + `0x`-hex + decimal keys; responds `201` (new, no target) or `200`, with `Location: /blobs/<hex>`, `X-Blob-Id`, `X-XBlob-Type`, optional `Content-Encoding`.
- Internal helpers: `createOsPipe`, `parseWindowNumber`, `isFileBackedBlob`, `notifyStreamClosedOnBus`, `buildPutResponseHeaders`, `appendToHostManagedPipe`.

## Behavior
- On stream completion it posts `XBLOB_STREAM_CLOSED_V0` to the router (data: `[blobHostWin, blobId, blobHostWin, sizeLow, sizeHigh]`) so bus consumers learn the final size.
- The `403` sender check is the blob-host's authentication: a creating client must identify its X window via `X-Sender-Win`/`Origin`; the `[SECURITY CHECK]` log line is present but the code does not actually verify the UNIX peer credential against `_NET_WM_PID` (log-only).

## Dependencies
- Imports: `fs`, `bun:ffi` (`dlopen`, `FFIType`, `ptr` — to call libc `pipe(2)` in `libc.so.6`). Everything else via `ctx` (incl. `xintent.parseXBlobAtRest`, `xintent.routerWin`).
- Used by: `cool-blob-host/xblob-server.js` (the `PUT` branch, and injected as `ctx.handlePut` into `POST`). Listed in the `modules` sync manifest (line 85).

## Notes
- `bun:ffi` + `libc.so.6` means this module is Bun/Linux-specific (direct `pipe(2)` for host-managed ReadableStreams). It will not run under plain Node.
- BufferedReadableStream pooling writes to `/tmp/xintent_blobs/stream_<hex>_<ts>_<rand>`; the read side (`openedFd`) points at that file while the source pipe is drained in, and `get.js` can serve it live or wait for `streamCompletedPromise` to promote to a plain `Blob`.
- The `lighterWin` parameter of the lighter's version was renamed `blobHostWin` in the move; several log lines still carry the legacy `[xblob-host]` prefix.
