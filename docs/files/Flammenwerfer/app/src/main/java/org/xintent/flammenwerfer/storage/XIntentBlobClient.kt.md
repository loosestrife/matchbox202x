# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XIntentBlobClient.kt

## Purpose
HTTP client for the session's XBLOB store: uploads a named byte stream to the session (`PUT /xblob`) and returns the assigned hex blob id, downloads a blob to a local file (`GET /xblob/<hexBlobId>` → `DownloadedBlob`), and deletes a blob (`DELETE /xblob/<hexBlobId>`).

## Role in the architecture
XBLOB is the monorepo's mechanism for moving binary data between clients (web File/Blob, files picked on desktop, media for transcoding/playback). Per the monorepo rule, XBlobs can only travel in the blob fields of messages, so large payloads are uploaded here first and referenced by id. `XIntentDispatcher` calls `uploadXBlob` before sending `media.Transcode`, `media.Play`, and `fs.SendTo` intents, passing the returned id as the `X-Attached-Blob-Id` request header; the incoming side is symmetric — `IncomingTransferManager` (the incoming data-transfer path for files the desktop sends via `ui.Copy`/`fs.SendTo`) calls `downloadXBlob` to save each blob into a per-transfer cache directory, then `unlinkXBlob` to free the remote blob once the file is on disk. `XIntentClient.unlinkXBlob` re-exports the delete for cleanup.

## Key exports / API
- `object XIntentBlobClient`
- `data class DownloadedBlob(file, fileName, mimeType, sizeBytes)` — result of a successful download.
- `unlinkXBlob(baseUrl: String, blobId: Long)`: no-op (with log) for `blobId <= 0`; otherwise `DELETE $baseUrl/xblob/<hex>` with 5 s connect/read timeouts and `X-Forwarded-By: flammenwerfer`.
- `suspend fun uploadXBlob(context, name, type, inputStream, size, onProgress)`: `PUT $serverUrl/xblob` with `Content-Type: <type>`, fixed-length streaming + `Content-Length` when `size > 0`, `Content-Disposition: attachment; filename="<name>"`, `X-Forwarded-By: flammenwerfer`; 8 KiB copy loop with `onProgress(bytesWritten, totalBytes)`; on 2xx extracts `blobId`/`blob` from the first JSON object in the body, else the `X-Blob-Id` response header; returns the hex blob id string or `null` on any failure.
- `suspend fun uploadXBlob(context, name, type, rawBytes)`: convenience overload over the input-stream variant.
- `fun parseContentDispositionFileName(header: String?): String?`: pulls the file name out of a `Content-Disposition` header — prefers the RFC 5987 `filename*=UTF-8''…` form (percent-decoded, `URLDecoder`), falls back to plain `filename="…"`.
- `fun normalizeMimeType(rawMime: String?): String`: strips parameters (`;…`), trims, lowercases; returns `""` when the result is not a `type/subtype` (no `/`).
- `suspend fun downloadXBlob(baseUrl, blobId, destinationDir, fallbackFileName, fallbackMimeType = "application/octet-stream", onProgress)`: returns `DownloadedBlob?`.
  - Returns `null` for `blobId <= 0`; `GET ${baseUrl.trimEnd('/')}/xblob/<hex>` with `Accept: */*` + `X-Forwarded-By: flammenwerfer`, executed through the shared trust-all `XIntentTransport.okHttpClient` (not `HttpURLConnection`); `null` on non-2xx, empty body, or any exception (all logged under `[XBlob Download]`).
  - Name/MIME resolution: file name from `Content-Disposition` via `parseContentDispositionFileName`, else `fallbackFileName` (else `transfer.bin`), sanitized to a leaf name (control chars and `:*?"<>|` → `_`, leading dots trimmed); MIME from `Content-Type` unless it is `application/octet-stream`, else the normalized `fallbackMimeType`, else `application/octet-stream`.
  - Streams the body into `File(destinationDir, <resolvedName>)` with a 64 KiB buffer (creating `destinationDir` if missing); `onProgress(bytesRead, totalBytes)` is throttled to at most one call per 100 ms, plus one final call where the total falls back to bytes read when `Content-Length` is unknown.

## Dependencies
- Imports: `android.content.Context`, `android.util.Log`, `kotlinx.coroutines.Dispatchers/withContext`, `okhttp3.Request`, `config.XIntentPreferences` (server URL), `core.XIntentLogManager`, `net.XIntentTransport` (shared `okHttpClient`), `protocol.XIntentProtocolParser` (`formatBlobIdHex`, `extractJsonObjects`), `java.io.{File, FileOutputStream, InputStream}`, `java.net.{HttpURLConnection, URL, URLDecoder}`.
- Used by: `XIntentClient` (`unlinkXBlob` re-export), `XIntentDispatcher` (`uploadXBlob` in `sendMediaTranscodeIntent`, `sendMediaPlayIntent`, `sendSendToIntent`/`resolveSendToBlobId`), `IncomingTransferManager` (`downloadXBlob` in `materializeTransfer`, `normalizeMimeType`, `unlinkXBlob` via `unlinkRemoteBlobOnce`), `audio.LocalAudioPlayer` (`unlinkXBlob` after playback); `IncomingTransferManagerTest` covers `parseContentDispositionFileName`.

## Notes
- The upload path takes the server URL from `XIntentPreferences.getServerUrl(context)`; the `unlinkXBlob` and `downloadXBlob` variants take an explicit base URL instead.
- Blob ids are 32-bit integers rendered as hex (`0x…`) by `XIntentProtocolParser.formatBlobIdHex`; both the upload response body JSON and the `X-Blob-Id` header are accepted as the id source.
- 15 s connect / 60 s read timeouts for uploads; progress is only reported when a total `size` was supplied. Downloads instead run on the shared OkHttp client (10 s connect, infinite read, 25 s pings).
- `TAG` is `"XIntentClient"` (shared logging tag with other modules), not `"XIntentBlobClient"`.
