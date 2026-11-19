# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XIntentBlobClient.kt

## Purpose
HTTP client for the session's XBLOB store. Uploads a named byte stream to the session (`PUT /xblob`) and returns the assigned hex blob id, or deletes a blob (`DELETE /xblob/<hexBlobId>`).

## Role in the architecture
XBLOB is the monorepo's mechanism for moving binary data between clients (web File/Blob, files picked on desktop, media for transcoding/playback). Per the monorepo rule, XBlobs can only travel in the blob fields of messages, so large payloads are uploaded here first and referenced by id. `XIntentDispatcher` calls `uploadXBlob` before sending `media.Transcode`, `media.Play`, and `fs.SendTo` intents, passing the returned id as the `X-Attached-Blob-Id` request header; `XIntentClient.unlinkXBlob` re-exports the delete for cleanup.

## Key exports / API
- `object XIntentBlobClient`
- `unlinkXBlob(baseUrl: String, blobId: Long)`: no-op (with log) for `blobId <= 0`; otherwise `DELETE $baseUrl/xblob/<hex>` with 5 s connect/read timeouts and `X-Forwarded-By: flammenwerfer`.
- `suspend fun uploadXBlob(context, name, type, inputStream, size, onProgress)`: `PUT $serverUrl/xblob` with `Content-Type: <type>`, fixed-length streaming + `Content-Length` when `size > 0`, `Content-Disposition: attachment; filename="<name>"`, `X-Forwarded-By: flammenwerfer`; 8 KiB copy loop with `onProgress(bytesWritten, totalBytes)`; on 2xx extracts `blobId`/`blob` from the first JSON object in the body, else the `X-Blob-Id` response header; returns the hex blob id string or `null` on any failure.
- `suspend fun uploadXBlob(context, name, type, rawBytes)`: convenience overload over the input-stream variant.

## Dependencies
- Imports: `android.content.Context`, `android.util.Log`, `kotlinx.coroutines.Dispatchers/withContext`, `config.XIntentPreferences` (server URL), `core.XIntentLogManager`, `protocol.XIntentProtocolParser` (`formatBlobIdHex`, `extractJsonObjects`), `java.io.InputStream`, `HttpURLConnection`/`URL`.
- Used by: `XIntentClient` (`unlinkXBlob` re-export), `XIntentDispatcher` (`uploadXBlob` in `sendMediaTranscodeIntent`, `sendMediaPlayIntent`, `sendSendToIntent`/`resolveSendToBlobId`).

## Notes
- The server URL comes from `XIntentPreferences.getServerUrl(context)`; the `unlinkXBlob` variant takes an explicit base URL instead.
- Blob ids are 32-bit integers rendered as hex (`0x...`) by `XIntentProtocolParser.formatBlobIdHex`; both the upload response body JSON and the `X-Blob-Id` header are accepted as the id source.
- 15 s connect / 60 s read timeouts for uploads; progress is only reported when a total `size` was supplied.
- `TAG` is `"XIntentClient"` (shared logging tag with other modules), not `"XIntentBlobClient"`.
