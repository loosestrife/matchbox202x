# cool-service-lighter/xblob-server.js

## Purpose
The XBLOB HTTP server itself: a plain Node `http` server that listens on the per-host Unix socket and dispatches requests to the three route modules (`get`/`put`/`post`).

## Role in the architecture
This is the transport that exposes the local blob host over HTTP-on-a-Unix-socket (the `XBLOB_SOCKET_PATH` advertised by `xblob-host.js`). It is the glue between the X11/blob world and ordinary HTTP clients: it builds the shared `ctx` (blob registry, id helpers, allocation, X client) that the route handlers consume, maps HTTP methods to handlers, and applies the fd-rights override when the kernel delivered an fd over the socket. It is the "server" in the XBlob create/read/broadcast API surface.

## Key exports / API
- `createXBlobSocketServer(sockPath, xintent=null, X=null, lighterWin=0)` — exported. Returns `{server, cleanup}`.
  - Removes any stale socket file at `sockPath`.
  - Best-effort `require('x11/lib/fdpass')` (enables fd passing over the X connection).
  - `http.createServer` handler, per request:
    - If `req.socket.receivedFd` is set → force `req.headers['content-encoding']='fd-rights'`.
    - Builds `ctx = {url, pathParts, hostBlobs, parseBlobId, toHexBlobId, allocateHostBlobId: (d, h) => allocateHostBlobId(d, h, X, lighterWin), xintent, X, lighterWin, logger, os}`.
    - `GET` → `handleGet`; `PUT` → `handlePut`; `POST` → sets `ctx.handlePut = () => handlePut(req,res,ctx)` then `handlePost`.
    - Any other method → `405` JSON.
    - 500 JSON on unexpected throw.
  - `server.listen(sockPath)`; logs on ready; `error` handler logs; `cleanup()` removes the socket file.

## Dependencies
- Imports: `fs`, `http`, `os`, `./xblob-globals` (`logger`, `hostBlobs`, `parseBlobId`, `toHexBlobId`, `allocateHostBlobId`), `./routes/get` (`handleGet`), `./routes/put` (`handlePut`), `./routes/post` (`handlePost`); optional `x11/lib/fdpass`.
- Used by: `cool-service-lighter/xblob-host.js` (`init` calls `createXBlobSocketServer`); listed in the `modules` sync manifest (line 72).

## Notes
- This is raw Node `http`, not Express — the "routes" are plain handler functions selected by method. There is no routing table beyond the method switch.
- The server binds to a Unix domain socket path (a file), not a TCP port; clients connect via that socket (e.g. `curl --unix-socket <path> http://localhost/blobs/<id>`). The path comes from `xblob-host.js` (`XBLOB_SOCKET_PATH` or `/tmp/xblob-<host>-<pid>.sock`).
- `allocateHostBlobId` is wrapped here to inject the module's `X`/`lighterWin`, so route handlers allocate bus-minted ids without importing the X client themselves.
- The `receivedFd` → `fd-rights` override is what lets a client hand the server a real file descriptor over the connection; `routes/put.js` then stores it as an `fd-rights` blob.
