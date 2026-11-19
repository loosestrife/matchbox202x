# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaActivity.kt

## Purpose
The "XIntent Play On…" activity: takes a media file (via a share/view intent) and lets the user send it to a discovered network `media.Play` target, either directly or via transcode.

## Role in the architecture
The phone-side media-output endpoint in the monorepo. It resolves a local content (`content://`) or `http(s)` URI and dispatches `media.Play` / `media.Transcode` intents to desktop XINTENT services (e.g. a DLNA / `cool-transcoder` target) through `PlayMediaController` → `XIntentDispatcher`. The UI shows the selected media metadata, the discovered target list (from the bridge's `/api/tags`), and live upload/transcode progress.

## Key exports / API
- `PlayMediaActivity` (`ComponentActivity`; manifest `exported` with `VIEW`/`BROWSABLE` for `video/*` + `audio/*` and `SEND` for `video/*` + `audio/*`): `onCreate` extracts the media URI via `PlayMediaController.extractMediaUri(intent)`, defaulting the MIME type to `video/*`.
- `PlayMediaScreen(modifier, mediaUri, initialMimeType, onClose)`: resolves `ResolvedMediaMetadata`, fetches targets (refreshable), shows a status card with a progress bar, and dispatches playback via `PlayMediaController.dispatchMediaPlay` with `onStatusUpdate` / `onProgressUpdate` / `onClose` callbacks.
- `SelectedMediaCard` (private): shows name / type / size.
- `MediaTargetsListSection` (private): lazy list of `XIntentClient.MediaPlayTarget` with per-target **Play** (direct) and **Transcode** buttons; shows "Scanning network for media.Play outputs…" while loading and an empty-state hint (XIntent server or DLNA daemon).

## Dependencies
- Imports: `FlammenwerferTheme` (internal); Compose Material3 (`TopAppBar`, `LazyColumn`), coroutines.
- References (same package): `PlayMediaController` (all dispatch logic), `XIntentClient.MediaPlayTarget`.
- Used by: `AndroidManifest.xml` (media view/share intent filters); launched from other apps' "Play On…" / share sheets.

## Notes
- `onClose` (the activity's `finish()`) is passed down to the controller and invoked on successful dispatch.
- The target list can be refreshed manually; if `/api/tags` returns no `media.Play` targets the controller fires `findDevices` once and retries (see `PlayMediaController`).
