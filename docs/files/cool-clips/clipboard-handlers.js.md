# cool-clips/clipboard-handlers.js

## Purpose
Helper library for the cool-clips clipboard daemon (`cool-clips/cool-clips.js`). Provides the X11 clipboard mechanics and data-handling utilities: on-the-fly image format conversion, chunked X11 property writes, SelectionNotify event construction, and normalization of XIntent/XBlob clipboard payloads into buffers, file paths, and X11 selection targets.

## Role in the architecture
Supports the "copy once, paste anywhere across machines" story: Flammenwerfer or other clients send `ui.Copy`/`fs.SendTo` intents carrying XBlobs to cool-clips; cool-clips persists the data, claims X11 `CLIPBOARD` selection ownership, and serves it to any X11 app in the session (local or `ssh -X` remote) via the standard selection protocol. The ImageMagick `convert` invocation implements the README's idea that the XINTENT router can call out to `convert` when a paste target accepts a different MIME type (e.g. `image/jpeg` from a webp source).

## Key exports / API
`module.exports`:
- `convertImageBuffer(inputBuffer, targetFormat)` — pipes a buffer through ImageMagick `convert - <fmt>:-` (strips `image/` prefix and `x-`), resolves with the converted buffer; rejects with a clear error when `convert` is missing.
- `changePropertyChunked(X, window, property, type, format, data, chunkSize=60000)` — writes property in ≤60000-byte chunks (first Replace, then Append) to avoid 16-bit packet length overflow.
- `buildSelectionNotifyBuffer(time, requestor, selection, target, property)` — builds the 32-byte X11 SelectionNotify event (opcode 31) buffer; property 0 = refused/failed.
- `sendSelectionNotify(X, time, requestor, selection, targetAtom, targetProp)` — sends the built SelectionNotify via `X.SendEvent`.
- `extractRawBufferFromContent(content)` — normalizes content to a `Buffer`: Buffer passthrough, numeric fd → `/proc/self/fd/N` read, fd-rights/file-path backed strings, base64/data-URL strings, else UTF-8.
- `persistClipboardFile(content, payloadName, rawBuf)` — reuses an existing resolvable file path, else writes the buffer to `/tmp/xintent_clipboard/<name>`; returns `{ fileName, filePath }`.
- `buildSupportedTargetsList(atoms, clip)` — X11 target atoms to advertise: text targets always; `text/uri-list` / `x-special/gnome-copied-files` when a file URI exists; `image/png|jpeg|bmp|webp|gif` for image clips; plus the clip's own MIME atom.
- `resolveBinarySelectionBuffer(clip, targetName)` — raw buffer for binary targets; runs image conversion when the requested image target differs from the clip's type (falls back to raw on convert failure).
- `resolveTextSelectionBuffer(clip)` — text buffer for text targets: local `/proc|/tmp|/dev` path reads, text data, file URI, rawBuf, or string fallback.

## Dependencies
- Imports: Node `fs`, `path`, `child_process` (`spawn` for ImageMagick).
- Used by: `cool-clips/cool-clips.js` (imports all of the above) and the root-level duplicate daemon `cool-clips.js` (via `path.join(__dirname, 'cool-clips', 'clipboard-handlers')`).

## Notes
- Requires ImageMagick `convert` on `PATH` for cross-format image paste; errors are descriptive (`'convert' (ImageMagick) is not installed.`).
- Clipboard files persist under `/tmp/xintent_clipboard/` (created if missing) — a shared, world-visible temp location; file names come from payload content.
- fd-based content (fd-rights) is read through `/proc/self/fd/`, i.e. zero-copy from a passed file descriptor.
- Internal (not exported): `isFileBackedData`, `resolveExistingFilePath`, `isLocalTempOrProcPath`.
