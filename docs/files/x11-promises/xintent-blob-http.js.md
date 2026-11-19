# x11-promises/xintent-blob-http.js

## Purpose
HTTP transport helpers for XBlob: PUT (create) and GET (read) a blob over either a local UNIX domain socket (the `XBLOB_SOCKET_PATH` advertised by the local XBlob host) or a localhost HTTP port, implementing the `XBlob/0.1` REST endpoints from `polyfills.md` (`PUT /blobs`, `GET /blobs/0x…`, `X-Blob-Id` response header).

## Role in the architecture
The blob data plane for the JS client library. `xintent.js` calls these for every `XBlobCreate`/`XBlobWrite`/`XBlobRead`, so this is how JS clients move payload bytes to/from their local XBlob host (xbus-daemon's blob host or a service-lighter blob host). It is the JS home of the fd-rights/file-path workaround: Node/Bun drop fds in HTTP, so over the unix socket an fd is encoded as a `/proc/<pid>/fd/<n>` file path (`file-path` content-encoding).

## Key exports / API
- `toHexBlobId(id)` / `parseBlobIdNumber(id)` — hex/number blob id normalization (`0x…`).
- `buildXBlobUserAgent(win=0, appId='xintent')` → `host:display/0xwin (app=…)`.
- `httpPutBlobsOverSocket(sockPath, blobData, senderWin, targetBlobId=null)` and `httpPutBlobsOverHttp(port, blobData, senderWin, targetBlobId=null)` → Promise of the new/confirmed blob id. PUT to `/blobs` (or `/blobs/0x…` when `targetBlobId` given); resolves the id from the `x-blob-id` response header or a JSON `{blobId|blob}` body.
- `httpGetBlobOverSocket(sockPath, hexBlobId, userAgent, acceptReadableStream=false)` / `httpGetBlobOverHttp(port, …)` → Promise of a parsed blob wrapper. Sends `Accept-Encoding: identity, base64, fd-rights` and `X-Accept-XBlob-Type: Blob, File` (or `BufferedReadableStream, ReadableStream, Blob, File` for streams); parses JSON responses directly, otherwise reconstructs an at-rest header block (`buildRawRestFromHttpResponse`) and runs `parseXBlobAtRest`.
- `getXBlobSocketPath(X, hostWin, atoms={})` — reads the `XBLOB_SOCKET_PATH` property (1024 bytes) off the host window.
- Internal: `normalizeSocketBlobData` (fd → `/proc/<pid>/fd/<n>` `file-path`), `serializePutBody`, `buildPutHeaders` (sets `Origin: host:display/0xwin`, `Accept-Encoding: identity, base64, fd-rights`), `openFilePathToFdIfNeeded` (re-hydrates a `file-path` GET response into a real fd via `fs.openSync`).

## Dependencies
- Imports: Node `fs`, `http`, `os`; `./xintent-at-rest` (`formatXBlobAtRest`, `parseXBlobAtRest`).
- Used by: `xintent.js` only (imports all five public functions; re-exports `getXBlobSocketPath` and the at-rest pair).

## Notes
- Ports: HTTP fallback port is resolved by the caller (`xintent.js`) as `XINTENT_PORT || PORT || 12345`; env vars read here are only `DISPLAY` (Origin/User-Agent).
- Timeouts: PUT 5000 ms; GET 30000 ms, or 5000 ms when `acceptReadableStream` is set.
- `httpPutBlobsOverSocket` throws if `senderWin` is missing; the HTTP variant tolerates a missing `senderWin` (Origin degrades).
- `fd-rights` content-encoding is honored on parse but node/bun cannot carry real fds, hence the `file-path` stand-in over the socket.
