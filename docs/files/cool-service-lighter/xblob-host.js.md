# cool-service-lighter/xblob-host.js

## Purpose
The X11-facing XBLOB host for cool-service-lighter: it owns the blob-host window, claims blob-host selection ownership, advertises the Unix-socket path, starts the blob HTTP socket server, and implements the host's file-picker intents (`fs.PickFile`/`fs.PickFilePath`) plus blob broadcast/destructor handling.

## Role in the architecture
This is the "dedicated XBlobHost window" created by `index.js`. It is the host-side half of the XBLOB protocol (the other half being `xblob-server.js` + routes for HTTP). It bridges the X11 world and the file/HTTP world: it turns `fs.PickFile*` intents into real `zenity` file selections wrapped as XBLOBs, it writes broadcast-received data back to a host file (`softLinks`), it destroys blobs (delegating to `xblob-globals`), and it announces itself to the bus master via an `XBLOB_HOST_CONNECT_V0` frame carrying its socket path + hostname.

## Key exports / API
- `init(g)` — async; stores `{X, lighterWin, blobHostWin, trackChild}`; interns `XBLOB_HOST_<hostname>` and claims it as selection owner on `blobHostWin`; claims `XBLOB_X_SERVER_LOCAL_BLOB_HOST` if unowned; computes `currentSocketPath` (`XBLOB_SOCKET_PATH` env or `/tmp/xblob-<host>-<pid>.sock`); starts `createXBlobSocketServer(...)` from `xblob-server.js`; advertises `XBLOB_SOCKET_PATH` property on `blobHostWin`.
- `sendHostConnectFrame(routerWin)` — async; resolves the bus-master blob host (selection owner of `XBLOB_X_SERVER_LOCAL_BLOB_HOST` or `XBLOB_X_SERVER_LOCAL_XBLOB_HOST`, else `routerWin`); if it's a different window, posts `XBLOB_HOST_CONNECT_V0` `[blobHostWin, blobHostWin, socketPathAtom, hostNameAtom]`.
- `pickFilePath(xiIntent)` — runs `zenity --file-selection`; wraps the chosen path as an `XBlobCreate` (`type: text/pathname`), `XBlobTransfer`s it to the router, and replies `fs.PickFileResponse` (FIN) with the blob; on error replies `http.500InternalServerError`.
- `pickFile(xiIntent)` — runs `zenity --file-selection`; reads the file, sniffs UTF-8, `XBlobCreate`s a `File` blob (text or base64), optionally `XBlobSoftLink`s it + records `softLinks[blob]=path` when `payload.holdOpenForWrites`, transfers it, replies `fs.PickFileResponse`.
- `xblobBroadcast(message)` — if the blob is a `softLink`, `XBlobRead`s the (possibly remote/`host`+`version`) blob and writes the bytes back to the host file.
- `handleXBlobDestructor(message)` — delegates to `xblob-globals.xblobDestructor`.
- Exports: `init`, `sendHostConnectFrame`, `pickFilePath`, `pickFile`, `xblobBroadcast`, `xblobDestructor`, plus re-exports `hostBlobs`, `softLinks`.
- Internal: `execShell(command)` (spawn shell, capture stdout, resolve trimmed or reject on nonzero exit).

## Dependencies
- Imports: `node:buffer` (`isUtf8`), `child_process` (`spawn`), `fs`, `os`, `path`, `../x11-promises/xintent` (`XBlobCreate`, `XBlobTransfer`, `XBlobSoftLink`, `XBlobRead`, `sendXIntentEventV0`, `routerWin`), `./xblob-globals` (`logger`, `softLinks`, `hostBlobs`, `xblobDestructor`), `./xblob-server` (`createXBlobSocketServer`).
- Used by: `cool-service-lighter/index.js` (imported as `pickFiles`; `init`, `sendHostConnectFrame`) and `./intent-dispatcher.js` (ctx `pickFiles` for `fs.PickFile*`, `xblobBroadcast`, `xblobDestructor`). Listed in the `modules` sync manifest (line 78).

## Notes
- File selection shells out to `zenity --file-selection` — the lighter's pickers are GUI-dependent; on a headless session this will fail/return empty (treated as "cancelled").
- The socket path is overridable via `XBLOB_SOCKET_PATH`; default is `/tmp/xblob-<hostname>-<pid>.sock`. It is advertised as the `XBLOB_SOCKET_PATH` window property so other processes can discover the HTTP endpoint.
- `blobHostWin` defaults to `lighterWin` if not supplied, but `index.js` always passes a distinct window (WM_NAME `XBLOB_HOST`).
- `pickFile`'s `holdOpenForWrites` path is what makes a picked file writable-by-others: the blob is soft-linked and the host keeps a `softLinks` entry so a later broadcast writes back into the user's original file.
