# route-xblob.js

## Purpose
HTTP handlers for XBlob operations: create/write (upload), read (download), transfer, grant, unlink, soft-link/soft-unlink, announce-host, broadcast, and the bridge-to-bridge direct-pull probe (`/xblob/pull`, always `501`). It translates raw HTTP request bodies into X11 `xintent` XBlob calls and renders blob payloads back over HTTP (raw or JSON).

## Role in the architecture
Used by `index.js` (all `/xblob/*` and `/blobs/*` routes). It is the blob I/O boundary between HTTP clients and the X11 blob store, relying on `server-globals.js` for card-window blob NAT translation and stream tracking.

## Key exports
Factory `module.exports = ({ X, clientWin }) => ({...})` returning `routeXBlobCreate`, `routeXBlobRead`, `routeXBlobTransfer`, `routeXBlobGrant`, `routeXBlobUnlink`, `routeXBlobSoftLink`, `routeXBlobSoftUnlink`, `routeXBlobAnnounceHost`, `routeXBlobBroadcast`, `routeXBlobPull`.

## API
- `routeXBlobCreate` — parses the upload body (`parseBlobCreatePayload`); if a `:blobId` param is present it `XBlobWrite`s to that blob, else `XBlobCreate`s. Reads the `x-origin-host` / `x-origin-blob-id` provenance headers (set by a near bridge hairpin-pushing `GET <origin>/xblob/<id>` → `PUT /xblob`) and, when either is present, logs `PUT/POST /xblob bridged from origin <host>:<blobId>` (missing parts as `unknown`). Returns `201` for new PUT uploads, `200` otherwise, with `X-Blob-Id` and `contentEncoding` headers.
- `routeXBlobRead` — `XBlobRead`s the target blob (with `acceptReadableStream: true`); responds via `sendRawHttpBlob` when the client wants raw (`wantsRawHttpBlobResponse`), else JSON `{ blobId, blob }`; `404` on error.
- `routeXBlobTransfer` / `routeXBlobGrant` — transfer/grant a blob to a grantee window (`XBlobTransfer`/`XBlobGrant`); `400` on invalid blobId.
- `routeXBlobUnlink` — `XBlobUnlink`; `400` on invalid blobId.
- `routeXBlobSoftLink` / `routeXBlobSoftUnlink` — soft link/unlink by a link window (grantee) (`XBlobSoftLink`/`XBlobSoftUnlink`).
- `routeXBlobAnnounceHost` — `XBlobAnnounceHost` with a host window.
- `routeXBlobBroadcast` — `XBlobBroadcast` with host/version.
- `routeXBlobPull` — the far-side half of the bridge-to-bridge transfer protocol (`polyfills.md`): reads `{ sourceHost, sourceBridgeUrl, sourceBlobId }` from the body, logs the request, sets `Matchbox-Bridge: 1.0`, and always responds `501` `{ status: 'not_implemented', message: 'Direct bridge-to-bridge pull not enabled on this bridge; fall back to streaming PUT /xblob.' }`, forcing the near bridge to transparently fall back to streaming push.
- Internals: `parseBlobId`/`toHexBlobId` (id parsing/formatting), `resolveSenderWin` (sender from `X-Card-Window`/`cardWin`), `resolveLocalBlobId` (translates a card virtual blob id to local via `serverGlobals.translateCardBlobToLocal`), `createTempFdForBuffer`, `extractRawUploadEncodingAndData`, `parseBlobCreatePayload`, `wantsRawHttpBlobResponse`, `formatContentDisposition`, `tryPipeFdStream`, `convertBlobPayloadToBuffer`, `sendRawHttpBlob`.

## Dependencies
### Imports
`fs`, `path`, `crypto`, `../x11-promises/xintent`, `../server-tools` (`Logger`), `./server-globals`.

### Used by
- `index.js` — registers the exported handlers on the `/xblob/*` and `/blobs/*` routes, including `POST /xblob/pull` → `routeXBlobPull`.
- `routeXBlobPull` (and the `/xblob/pull` endpoint) is the far-side target of the near-bridge direct-pull fast path in the transfer protocol in `polyfills.md`; the near-side caller verified in this repo is Flammenwerfer `storage/XIntentBlobClient.kt` (`requestDirectPull` → `POST <targetBaseUrl>/xblob/pull`, with push/hairpin fallback on `501`/`502`).

## Notes
- `createTempFdForBuffer` writes a buffer to `/tmp/xintent_blobs`, unlinks the file, and returns the open fd as `/proc/<pid>/fd/<fd>` for fd-rights transfer.
- `formatContentDisposition(disposition, rawName)` emits an RFC 5987-style `Content-Disposition`: an ASCII-safe `filename="..."` (CR/LF, quotes, backslashes, and non-ASCII bytes replaced with `_`) plus `filename*=UTF-8''<percent-encoded name>`.
- `tryPipeFdStream` streams a blob that is a numeric fd or `/proc/`/`/dev/` path directly into the response (`fs.createReadStream(...).pipe(res)`), registering a card stream for backpressure tracking, and sets `Content-Disposition` via `formatContentDisposition('attachment', name)` when the blob has a name; `sendRawHttpBlob` otherwise buffers and sends, using the same `attachment` disposition for named blobs and bare `inline` for unnamed non-JSON blobs.
- `wantsRawHttpBlobResponse` prefers raw for `GET`/`?format=http`, or when `Accept` matches `*/*`, `audio/`, `image/`, `text/`, `application/octet-stream`; `req.body.json` forces JSON.
- Blob id resolution accepts hex (`0x…`), decimal, or raw ids; card virtual ids are translated to local ids before X11 calls.
