# cool-service-lighter/routes/get.js

## Purpose
The GET route handler for the XBLOB HTTP-over-Unix-socket server. It serves blob metadata and blob bytes back to any HTTP client (browser, Flammenwerfer, other services) that is given a blob URL.

## Role in the architecture
One of three route modules (`get`/`put`/`post`) that `xblob-server.js` mounts on the per-host XBlob socket (`XBLOB_SOCKET_PATH`). It is the read/serve side of the XBLOB protocol: a client that received a `Location: /blobs/<hexId>` (from a PUT/POST) or an `X-Blob-Id` comes back here to actually download the content. It negotiates how the bytes are returned — JSON metadata, a zero-copy pipe of an open fd, or an in-memory buffer — based on the blob's stored `xblobType`/`_dataType`/`contentEncoding` and the receiver's `Accept`/`X-XBlob-Type`/query params.

## Key exports / API
- `handleGet(req, res, ctx)` — exported handler. `ctx = {url, pathParts, hostBlobs, parseBlobId, toHexBlobId, logger, os}`.
  - `GET /`, `GET /ping`, `GET /status` → `200 {status:'ok', host}`.
  - Blob GET: extracts the blob id from the path (`/blobs/<id>` or `/xblob/<id>`; `extractRawBlobIdFromPath`), 404 if none or if the path ends in `/broadcast`. Looks up the blob in `hostBlobs` (`lookupHostBlob` tries numeric, hex `0x…`, decimal, and raw-string keys). 404 if absent; else `serveFoundBlob`.
  - `serveFoundBlob`:
    - If the stored blob is an in-progress `BufferedReadableStream` and the receiver did not opt in to streams, awaits `streamCompletedPromise` to promote it to a `Blob` before serving.
    - `wantsJson` (Accept includes `application/json`, or path includes `XBlobRead`) → `sendJsonBlobMetadata` (JSON with `blob` object; if an `openedFd` is set, reports `data=/proc/<pid>/fd/<fd>`, `_dataType`/`contentEncoding` `file-path`, and `size` from `fstat`).
    - Else `resolveBlobFdPath` (fd → `/proc/self/fd/<fd>`, lseek to 0 unless unbuffered pipe) → `pipeFdPathResponse` (streams the fd via `fs.createReadStream(...).pipe(res)` with `X-Blob-Id`/`X-XBlob-Type` headers, no `Content-Length` for streams).
    - Else `serializeBlobDataToBuffer` → `200` with `Content-Type`, `Content-Length`, `Accept-Encoding: identity, base64, fd-rights, file-path`, optional `Content-Encoding`.
- Internal helpers: `extractRawBlobIdFromPath`, `lookupHostBlob`, `sendJsonBlobMetadata`, `resolveBlobFdPath`, `pipeFdPathResponse`, `serializeObjectBlobData`, `serializeBlobDataToBuffer`, `resolveBlobContentEncoding`, `receiverAcceptsBufferedReadableStream`.

## Dependencies
- Imports: `fs`. (All blob state and id helpers come in via `ctx` from `xblob-server.js`/`xblob-globals.js` — no direct internal imports.)
- Used by: `cool-service-lighter/xblob-server.js` (the `GET` branch of the socket server); listed in the `modules` sync manifest (line 81).

## Notes
- Blob ids are looked up under multiple key spellings (number, `0x`-hex string, decimal string, raw path string) because `hostBlobs` is populated with all of them on PUT; `lookupHostBlob` reproduces that on the read path.
- "Unbuffered pipe" = `xblobType` `ReadableStream`/`MediaStream` or `isPipe`; those are never lseeked (they are live pipes), while file-backed fds are rewound to 0 before serving.
- `receiverAcceptsBufferedReadableStream` checks `X-Accept-XBlob-Type`/`X-XBlob-Type`/`Accept` headers and `?acceptBufferedReadableStream=1`/`?acceptReadableStream=1`/`?xblobType=...` query params to decide whether to hand over a live stream or wait for completion.
- All responses carry `X-Blob-Id` (hex) and `X-XBlob-Type` so the receiving side can correlate the bytes to the bus blob.
