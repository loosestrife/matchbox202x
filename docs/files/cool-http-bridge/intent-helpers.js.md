# intent-helpers.js

## Purpose
Shared helper functions for the intent HTTP→X11 streaming path: multipart response framing, XBlob frame writing, payload validation/normalization, logging summarization, channel-control parsing, and intent dispatch selection.

## Role in the architecture
Used by `route-intent.js` only. It implements the "HTTP stream" protocol: an intent request opens a long-lived `multipart/mixed` HTTP response, and each X11 channel message from the device is written as a part (JSON frame and/or XBlob frame). Channel open/close (SYN/FIN control words) is tracked here.

## Key exports
`writeJsonFrame`, `writeXBlobFrame`, `createMessageFromXHandler`, `validateAndNormalizeIntentPayload`, `buildIntentLogPayload`, `applyRequestHeadersToPayload`, `parseChannelControlOptions`, `resolveIntentDispatchFn`, `extractRawBlobRef`.

(Non-exported internals: `resolveStringBlob`, `serializeBlobPayloadToBuffer`, `ensureMultipartHeaders`, `buildFrameCustomHeaders`, `fetchAndWriteAttachedBlob`, `finalizeStreamOnFin`, `summarizeBlobForLog`.)

## API
- `writeJsonFrame(res, state, boundary, data, customHeaders={})` — writes one JSON part of the multipart stream (ensures headers via `ensureMultipartHeaders`), calls `res.flush()` if available.
- `writeXBlobFrame(res, state, boundary, logger, blobData, customHeaders={})` — serializes a blob to a Buffer (`serializeBlobPayloadToBuffer`) and writes one XBlob part with `Content-Type`, `Content-Length`, `Content-Disposition`, `X-XBlob-Type`, plus custom headers; logs the frame.
- `createMessageFromXHandler(ctx)` — returns the per-channel async message handler. For each X11 frame it: broadcasts `eventData` to WS clients, writes a JSON frame with custom intent headers (`X-Attached-Blob-Id`, `X-Tx-Id`, `X-Channel-Control`), fetches+writes the attached XBlob unless `Prefer: return=minimal`, and finalizes the stream on FIN (`controlWord & 2`) or `disposition: 'final'` (also keep-alive initial responses `sys.LiveMigrateResponse` / `term.GetOutStreamResponse`).
- `validateAndNormalizeIntentPayload(req, intent)` — ensures `req.query.app`/path intent match the payload intent (throws `HttpError(400)` on mismatch), defaults `payload.intent`.
- `buildIntentLogPayload(req, payload)` — returns a log-safe copy with `dataBlob`/`blob` summarized (`summarizeBlobForLog`) and X-Channel/X-Channel-Control/X-Forwarded-By headers attached.
- `applyRequestHeadersToPayload(req, payload)` — propagates `Prefer` (return=minimal) and `Connection` headers into `payload.headers`/`payload.Prefer`.
- `parseChannelControlOptions(req, payload)` — parses `X-Channel-Control` SYN/FIN into a control word; returns `{ reqControlWord, opensChannel }`.
- `resolveIntentDispatchFn(intent)` — picks the xintent dispatcher: `sendXAudioPlayV0` / `sendXAudioControlV0` (fallback `sendXIntentIntentV0`) for `xaudio.Play*`/`XAudioPlay*`/`xaudio.Control*`/`XAudioControl*`, else `sendXIntentIntentV0`.
- `extractRawBlobRef(req, payload)` — resolves an attached-blob ref from `X-Attached-Blob-Id`/`X-Blob-Id` headers or `payload.dataBlob|sample|blob|blobId|BlobId`; deletes the consumed payload fields and returns the ref.

## Dependencies
`fs`, `../server-tools` (`HttpError`), `../x11-promises/xintent`.

## Notes
- `serializeBlobPayloadToBuffer` accepts Buffer, fd number (reads `/proc/self/fd/<n>`), string (path, base64, or utf8 via `resolveStringBlob`), object (JSON), or other.
- `ensureMultipartHeaders` writes 200 with `Matchbox-Bridge: 1.0` and no-cache headers once per stream (`state.headersSent`).
- `finalizeStreamOnFin` ends the multipart stream (or plain JSON if no headers sent), removes the audio stream by cookie/OutputId, and deletes the channel session (function form or direct table delete).
