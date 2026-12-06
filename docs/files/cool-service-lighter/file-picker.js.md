# cool-service-lighter/file-picker.js

## Purpose
Local file-picking implementation for cool-service-lighter: handles `fs.PickFile` / `fs.PickFilePath` intents (via `zenity --file-selection`), packages the picked result as an XBLOB, and keeps soft-linked blobs written back into local files via XBLOB broadcast/destructor frames.

## Role in the architecture
This is the lighter's file-picker + soft-link writeback half. `intent-dispatcher` routes `fs.PickFile`/`fs.PickFilePath` intent frames, and `XBLOB_BROADCAST_V0`/`XBLOB_DESTRUCTOR_V0` frames, to it. Blob storage/transfer is no longer done here: blobs are created and transferred to the router via `xintent.XBlobCreate`/`XBlobTransfer` (natted to the standalone `cool-blob-host` daemon on this host), and this file only manages the local-file side of picker results — reading the picked file into a blob, and writing broadcast updates back into a soft-linked local file. The picker logic here previously lived in the deleted `xblob-host.js`; the blob-host window/selection/Unix-socket duties moved out to the standalone `cool-blob-host` module.

## Key exports / public API
- `init(g)` — sets module state `{X, lighterWin, trackChild}` (`trackChild` is a no-op until the real `process-supervisor.trackChild` is swapped in).
- `pickFilePath(xiIntent)` — runs `zenity --file-selection`, creates a `text/pathname` XBLOB (the path string as the blob data), transfers it to the router, and sends an `fs.PickFileResponse` event (controlWord 2 = FIN, `disposition: 'final'`) carrying the blob. On error, sends an `http.500InternalServerError` event (`disposition: 'error'`).
- `pickFile(xiIntent)` — same zenity dialog, then `fs.readFileSync` of the picked file; detects UTF-8 via `node:buffer` `isUtf8` and creates a `File` XBLOB (`text/plain`/`text`, or `application/octet-stream`/`base64`). If `payload.holdOpenForWrites` is set, soft-links the blob (`XBlobSoftLink`) and records `softLinks[blob] = pathname`; transfers to the router; sends `fs.PickFileResponse` (or the 500 event).
- `xblobBroadcast(message)` — for a soft-linked blob, `XBlobRead`s the current blob content (honoring `message.host`/`message.version`) and `fs.writeFileSync`s it back to the linked local file (text, base64, or raw Buffer).
- `xblobDestructor(message)` — removes `softLinks[blob]` and `XBlobSoftUnlink`s the blob.
- `softLinks` — the shared `blob -> localPath` map (module state, exported for inspection).

## Behavior
- Internal `execShell(command)` spawns `zenity --file-selection` with `shell: true`, piped stdout; resolves the trimmed stdout on exit 0, rejects on nonzero exit or spawn error; the child is tracked via `trackChild` so it is killed on lighter shutdown.
- Both pickers respond on `xiIntent.channel` to the router (`xintent.routerWin`) with `senderWin = lighterWin`; an empty/cancelled selection is treated as an error (500 event, 'File selection cancelled').
- `pickFile` reads the file synchronously into the blob, so the picker result is a snapshot of the file at pick time; later updates reach the local file only through `xblobBroadcast` writeback for blobs soft-linked with `holdOpenForWrites`.
- `xblobBroadcast` is a no-op for blobs not in `softLinks`, and writes only when the payload decodes to text/base64/Buffer.

## Dependencies
- Imports: `node:buffer` (`isUtf8`), `child_process` (`spawn`), `fs`, `path`, `../x11-promises/xintent` (`XBlobCreate`, `XBlobTransfer`, `XBlobSoftLink`, `XBlobSoftUnlink`, `XBlobRead`, `sendXIntentEventV0`, `routerWin`).
- Used by: `cool-service-lighter/index.js` (`pickFiles.init`; `pickFiles` passed into the dispatcher ctx), and via that ctx `./intent-dispatcher.js` (`fs.PickFilePath`/`fs.PickFile` handlers, `xblobBroadcast`/`xblobDestructor`). Listed in the `modules` sync manifest (docs/README.md, cool-service-lighter section).

## Notes
- Requires `zenity` on PATH (the only picker used; there is no fallback dialog).
- Blob frames are addressed to `xintent.routerWin`; the router nats the blobs to the local `cool-blob-host` daemon (owner of `XBLOB_HOST_<hostname>`), so the lighter no longer holds any blob map of its own (per AGENTS.md, XBlobs are natted at bridges and in the runtime).
