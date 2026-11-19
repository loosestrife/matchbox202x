# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaController.kt

## Purpose
Non-UI controller for the media-play flow: URI/metadata resolution, network target discovery, and direct/transcoded `media.Play` dispatch.

## Role in the architecture
Sits between `PlayMediaActivity` and the XINTENT dispatch layer. Reuses `XIntentCatalogParser` (`/api/tags`) for target discovery, `SendIntentController` for share-intent URI extraction, and `XIntentDispatcher` (`sendMediaPlayIntent`, `sendMediaTranscodeIntent`) for transport. The transcode path implements the monorepo XBlob flow: the transcoded output is returned as an attached XBlob ID (or stream URL) and passed to `media.Play` with `data_blob` / `xblobType: "Blob"`.

## Key exports / API
- `data class ResolvedMediaMetadata(fileName, fileSize, mimeType, isUriSchemeHttp)`.
- `object PlayMediaController`:
  - `extractMediaUri(intent?)`: `ACTION_SEND` / `ACTION_SEND_MULTIPLE` → `SendIntentController.extractStreamUri`, else `intent.data` with a fallback.
  - `fetchTargets(context)`: `XIntentCatalogParser.fetchApiTags` → `parseMediaPlayTargets`; if empty, sends a `findDevices` intent and retries once; on total failure falls back to a static `user-desktop` target.
  - `resolveMediaMetadata(context, mediaUri, initialMimeType)`: queries `DISPLAY_NAME` / `SIZE` via `ContentResolver` (on `Dispatchers.IO`), falling back to the last path segment.
  - `dispatchMediaPlay(context, mediaUri, metadata, target, transcode, onStatusUpdate, onProgressUpdate, onClose)`: routes to direct or transcode dispatch.
  - private `dispatchDirectPlay`: `XIntentDispatcher.sendMediaPlayIntent` with `dataType` `base64` (stream input) or `url` (http(s) URI), reporting MB upload progress.
  - private `dispatchTranscodedPlay`: `sendMediaTranscodeIntent` to `cool-transcoder` (`preferMinimal = true`, `targetAccept`), then extracts `url` / `mimeType` from the last JSON in the response or the `attachedBlobId`, and calls `sendMediaPlayIntent` with `dataBlob` / `xblobType="Blob"` (size 0).
  - private `loadPayloadData` (base64 vs url payload helper).

## Dependencies
- Imports: `XIntentProtocolParser` (JSON extraction) (internal); coroutines (`Dispatchers.IO`, `withContext`), `Base64`, `OpenableColumns`.
- References (same package): `XIntentCatalogParser`, `XIntentDispatcher`, `SendIntentController`, `XIntentClient.MediaPlayTarget`.
- Used by: `PlayMediaActivity.kt`.

## Notes
- The transcode target app is hardcoded to `cool-transcoder`; the direct/fallback target is `user-desktop`.
- http(s) URIs are streamed by reference (no download); `content://` URIs are read fully into base64 — large files get base64-bloated.
- The transcode path does not set `size` (0L) on the play intent, relying on the blob ID.
