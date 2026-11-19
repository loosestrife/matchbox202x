# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentController.kt

## Purpose
Suspend-function controller that performs the actual share/pick operations for `SendIntentActivity`: extracting shared URIs from Android intents, discovering `fs.SendTo` targets, sending text/files to the desktop session, transcoding media before sending, and implementing "open file from desktop" (GET_CONTENT) by calling `fs.PickFile` on the desktop and returning the bytes to the requesting app.

## Role in the architecture
Sits between the Android share/pick UI and the X session. It resolves content URIs via `ContentResolver`, uploads file bytes to the session as XBLOBs (through `XIntentDispatcher` → `XIntentBlobClient`), and talks the XINTENT HTTP protocol (`fs.SendTo`, `media.Transcode`, `media.Play`, `fs.PickFile`) against the session server URL from `XIntentPreferences`. Target discovery goes through `XIntentCatalogParser.fetchApiTags` (`/api/tags`) so the phone only offers destinations the desktop actually advertises.

## Key exports / API
- `object SendIntentController`
- `extractStreamUri(intent)`: pulls `EXTRA_STREAM` (single parcelable or `EXTRA_STREAM` array; type-safe `getParcelableExtra` on TIRAMISU+, deprecated variant below), else first clip-data item URI, else `intent.data`.
- `queryDisplayName(context, uri)`: `OpenableColumns.DISPLAY_NAME` lookup.
- `fetchSendToTargets(context)`: `fetchApiTags` + `parseSendToTargets`; on failure falls back to a single "Desktop Target (<default remote device>)" using `XIntentPreferences.getDefaultRemoteDevice`.
- `performTextShare(context, text, targetApp)`: fs.SendTo of `shared_text.txt` (`text/plain`, dataType `text`).
- `performUriShare(context, uri, mimeType, targetApp, onProgress)`: resolves name/size/mime, streams the file via fs.SendTo with MB progress callback; `dataType` is `text` for text/* else `base64`.
- `performTranscodedUriShare(context, uri, mimeType, target, onProgress)`: media.Transcode to `cool-transcoder` (target accept from `target.accept`, else `video/mpeg; codecs="h264, aac", video/mp4; codecs="h264, aac"`), then media.Play of the returned blob/`url` to `target.appId`.
- `performGetContent(activity)`: fs.PickFile to `XIntentPreferences.getTargetApp(activity, 1)`; extracts file bytes via `XIntentProtocolParser.extractFileFromPickFileResponse`, writes to `cacheDir`, returns `Activity.RESULT_OK` with a FileProvider URI (`<packageName>.fileprovider`, FLAG_GRANT_READ_URI_PERMISSION) or RESULT_CANCELED.

## Dependencies
- Imports: `android.app.Activity`, `android.provider.OpenableColumns`, `androidx.core.content.FileProvider`, `kotlinx.coroutines.Dispatchers/withContext`, `config.XIntentPreferences`, `protocol.XIntentProtocolParser`, `java.io.File`; app classes `XIntentClient` (SendToTarget, Result), `XIntentDispatcher`, `XIntentCatalogParser`.
- Used by: `SendIntentActivity` (all five public entry points).

## Notes
- Only the first shared URI is handled for SEND_MULTIPLE (single-URI extraction).
- The transcoded-share path assumes the transcode response's last JSON object carries `url`/`mimeType`; the actual payload is referenced by the `attachedBlobId` (`dataBlob`), size is passed as 0 to media.Play (the blob id is authoritative).
- FileProvider authority is hardcoded as `"<applicationId>.fileprovider"`; the matching `<provider>` and `@xml/file_paths` live in AndroidManifest.xml.
- `performGetContent` runs on the caller's activity (must have a cache dir) and blocks the activity result flow, so the requesting app waits for the desktop file pick.
