# x11-promises/xintent-at-rest.js

## Purpose
Serialization/parsing of XBlobs into the "at-rest" HTTP-like representation: a block of `Key: value` header lines (CRLF-terminated) followed by a body, as sketched in `polyfills.md` (`GET /blobs/0x67 XBlob/0.1`). Produces/consumes the `{ xblobType, type, size, name, data, _dataType }` shape.

## Role in the architecture
Transport-agnostic codec shared by the JS blob HTTP layer (`xintent-blob-http.js`) and re-exported from `xintent.js`. Any HTTP endpoint that serves or receives an XBlob (xbus-daemon's xblob host, cool-http-bridge, cool-service-lighter) round-trips through these two functions, so header semantics must stay in sync with the Python port `xintent_at_rest.py`.

## Key exports / API
- `formatXBlobAtRest(blobData)` → `Buffer`. Accepts either a wrapper object (`{ data, xblobType, name, type, size, _dataType, contentEncoding, acceptEncoding, headers }`) or a raw value (Buffer / object / string) and emits:
  - `Content-Type`, `Content-Length`, optional `Content-Encoding` (unless `identity`), optional `Accept-Encoding`, optional `Content-Disposition: attachment; filename="…"` (which also flips a missing `xblobType` to `File`), `X-XBlob-Type`, then extra headers from `blobData.headers`/`messageHeaders` (skipping reserved header names), then the body.
- `parseXBlobAtRest(raw)` → wrapper object with `headers` map and `contentEncoding`. Splits headers/body on `\r\n\r\n` (falls back to `\n\n`); decodes body by `Content-Encoding`/`Content-Transfer-Encoding` (`fd-rights`, `base64`, `identity`) or by `Content-Type` (`application/json`/`+json` → parsed JSON, `text/*` → text, else binary Buffer). Returns a default empty-Blob for null input.
- Internal helpers (not exported): `isBlobWrapper`, `serializeWrapperData`, `resolveDataType` (text/json/base64/binary), `resolveMimeType`, `resolveContentEncoding`, `appendExtraHeaders`, `splitHeaderAndBody`, `extractDispositionFilename`, `decodeByTransferEncoding`, `decodeByContentType`.
- `_dataType` vocabulary: `text`, `json`, `base64`, `binary`, `fd-rights`, `file-path`, `identity`, or null.

## Dependencies
- Imports: none (pure Node `Buffer`).
- Used by: `xintent-blob-http.js` and `xintent.js` (both import and re-export both functions); transitively `cool-http-bridge/ws-server.js`, `cool-http-bridge/route-xblob.js`, `cool-service-lighter/routes/put.js`, `tests/test-xblob.js`.

## Notes
- A "blob wrapper" is any object carrying `data` or `xblobType` but NOT `intent`/`event`/`action` — intent/event payloads pass through unwrapped so JSON intent frames stay recognizable.
- `RESERVED_HEADERS` (content-type/length/encoding/disposition, accept-encoding, x-xblob-type) are never duplicated from user-supplied `headers`.
- `parseXBlobAtRest` with no separator treats the whole input as headers (empty body); body decoding is lossy-by-design (base64 decode falls back to raw text on decode failure).
