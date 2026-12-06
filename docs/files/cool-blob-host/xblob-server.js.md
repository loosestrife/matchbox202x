# cool-blob-host/xblob-server.js

## Purpose
The XBLOB HTTP server itself: a plain Node `http` server that listens on the per-host Unix socket and dispatches requests to the three route modules (`get`/`put`/`post`).

## Role in the architecture
This is the transport that exposes the local blob host over HTTP-on-a-Unix-socket (the `XBLOB_SOCKET_PATH` advertised by `index.js` on the `XBLOB_HOST` window). It is the glue between the X11/blob world and ordinary HTTP clients: it builds the shared `ctx` (blob registry, id helpers, allocation, X client, remote-fetch callback) that the route handlers consume, maps HTTP methods to handlers, and applies the fd-rights override when the kernel delivered an fd over the socket. The `options.fetchRemoteBlob` hook is how a local cache miss in `routes/get.js` triggers the NUMA-routed multi-hop fetch in `remote-fetch.js`, so the local socket is also the data-plane entry point for remote lookups.

## Key exports / public API
- `createXBlobSocketServer(sockPath, xintent=null, X=null, blobHostWin=0, options={})` — exported. Returns `{server, cleanup}`.
  - Removes any stale socket file at `sockPath`.
  - Best-effort `require('x11/lib/fdpass')` (enables fd passing over the X connection).
  - `http.createServer` handler, per request:
    - If `req.socket.receivedFd` is set → force `req.headers['content-encoding']='fd-rights'`.
    - Builds `ctx = {url, pathParts, hostBlobs, parseBlobId, toHexBlobId, allocateHostBlobId: (d, h) => allocateHostBlobId(d, h, X, blobHostWin), xintent, X, blobHostWin, fetchRemoteBlob, logger, os}` where `fetchRemoteBlob` is `options.fetchRemoteBlob || null`.
    - `GET` → `handleGet`; `PUT` → `handlePut`; `POST` → sets `ctx.handlePut = () => handlePut(req,res,ctx)` then `handlePost`.
    - Any other method → `405` JSON.
    - 500 JSON on unexpected throw.
  - `server.listen(sockPath)`; logs on ready; `error` handler logs; `cleanup()` removes the socket file.

## Behavior
- The server binds to a Unix domain socket file, not a TCP port; clients connect via that path (e.g. `curl --unix-socket <path> http://localhost/blobs/<id>`).
- `allocateHostBlobId` is wrapped here to inject this module's `X`/`blobHostWin`, so route handlers allocate bus-minted ids without importing the X client themselves.
- The `receivedFd` → `fd-rights` override is what lets a client hand the server a real file descriptor over the connection; `routes/put.js` then stores it as an `fd-rights` blob.

## Dependencies
- Imports: `fs`, `http`, `os`, `./xblob-globals` (`logger`, `hostBlobs`, `parseBlobId`, `toHexBlobId`, `allocateHostBlobId`), `./routes/get` (`handleGet`), `./routes/put` (`handlePut`), `./routes/post` (`handlePost`); optional `x11/lib/fdpass` (best-effort).
- Used by: `cool-blob-host/index.js` (`startBlobHost` calls `createXBlobSocketServer(currentSocketPath, xintent, X, blobHostWin, { fetchRemoteBlob })`). Listed in the `modules` sync manifest (line 78).

## Notes
- This is raw Node `http`, not Express — the "routes" are plain handler functions selected by method. There is no routing table beyond the method switch.
- Moved here from `cool-service-lighter/` when the XBLOB host was split out into this standalone daemon; the lighter's old `xblob-host.js` X11 host role is now `index.js`, and the `lighterWin` parameter was renamed `blobHostWin`.
- The socket path comes from `index.js` (`$XBLOB_SOCKET_PATH` or `os.tmpdir()/xblob-<hostname>-<pid>.sock`), which advertises it as the `XBLOB_SOCKET_PATH` property on the blob host window.
