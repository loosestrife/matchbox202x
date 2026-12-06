# cool-blob-host/x11-prop-transport.js

## Purpose
ICCCM `INCR`-style chunked X11 window-property fallback transport for XBlobs — the **slow path** (cost 1000, `x11-property`) used when the SSH ControlMaster fast path is unavailable.

## Role in the architecture
When a hop cannot be accelerated by a ControlMaster `-L`/`-R` forward, blob bytes are still moved — but across the X server's event loop instead of a dedicated data channel. This module implements both directions of that transfer:
- **Provider side** (`handleX11FetchRequest`): serving a blob to a requester by writing 128 KiB chunks into the requester's window property and waiting for a `PropertyDelete` ack per chunk (the INCR handshake), then a 0-byte EOF.
- **Requester side** (`fetchBlobViaX11Property`): sending an `XBLOB_X11_FETCH_REQ_V0` frame, then consuming chunks as they arrive (`GetProperty` with `delete=1`, which both reads and removes the property, sending the `PropertyDelete` ack back to the provider), concatenating, and deserializing.

It also owns the (de)serialization format that maps an in-memory blob object to a JSON envelope `{ meta, dataBase64 }` and back.

## Key exports / public API
- `DEFAULT_CHUNK_SIZE` — `128 * 1024` (128 KiB), safely under X11 request-size limits.
- `handleX11FetchRequest({ X, rawX, ev, lookupOrFetchBlob })` — provider; `ev.data` is `[requesterWin, blobId, xferAtom, reqChunkSize]`.
- `fetchBlobViaX11Property({ X, rawX, blobHostWin, providerHostWin, blobId, chunkSize, timeoutMs })` — requester; returns the deserialized blob or rejects.
- `serializeBlobForX11(blobData)` / `deserializeBlobFromX11(buf)` — the wire format (see Notes).

## Behavior
- **Slot atoms:** 32 interned atoms `XBLOB_XFER_SLOT_<i>` are round-robined by `acquireTransferAtom`, so concurrent transfers use distinct property slots.
- **Provider:** enables `PropertyChange` on the requester window, serializes the blob, then for each chunk writes `ChangeProperty(..., chunk)` and `await`s the matching `PropertyNotify` state 1 (delete ack, 15s timeout). A missing blob or an error still writes a 0-byte chunk so the requester is unblocked; the final 0-byte chunk is EOF.
- **Requester:** acquires a slot atom, sends `XBLOB_X11_FETCH_REQ_V0` (data `[blobHostWin, blobId, xferAtom, chunkSize]`), and on each `PropertyNotify` state 0 does `GetProperty(1, ...)` (the `delete=1` form) to read-and-clear the chunk. A 0-length read is EOF (resolves with the deserialized blob, or rejects "did not have blob" if no chunks were seen). Overall 30s timeout.
- `waitForPropertyDelete(rawX, targetWin, propAtom, timeoutMs)` is the ack primitive shared by both sides.

## Dependencies
- Imports: `fs` (reads `/proc/self/fd/<fd>` for `openedFd` blobs), `../x11-promises/x11-promises` (`eventMask`), `../x11-promises/xintent` (`atoms`), `./xblob-globals` (`logger`).
- Used by: `./index.js` (`handleX11FetchRequest`, wired to `XBLOB_X11_FETCH_REQ_V0`) and `./remote-fetch.js` (`fetchBlobViaX11Property`, the slow-path fetch). Listed in the `modules` sync manifest (line 81).

## Notes
- **Wire format:** `serializeBlobForX11` builds `{ meta: { type, xblobType, name, _dataType, contentEncoding, size }, dataBase64: <base64 of raw bytes> }` as a UTF-8 JSON string. It materializes `openedFd` (via `/proc/self/fd/`), `Buffer`, base64/utf8 string, and JSON-object payloads into a single raw buffer. `deserializeBlobFromX11` reverses it and re-derives `_dataType`/`contentEncoding` (`json` / `text` / `base64` / `binary`).
- The `delete=1` `GetProperty` is load-bearing: it is what sends the `PropertyDelete` ack the provider waits on, closing each chunk of the INCR-style handshake.
- This transport is intentionally slow and chatty (one round-trip per 128 KiB) — it is a correctness fallback, not a performance path; the `ui.Alert` in `alert.js` prompts the user to enable the fast path.
