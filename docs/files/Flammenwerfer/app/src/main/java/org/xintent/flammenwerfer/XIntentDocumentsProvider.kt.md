# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDocumentsProvider.kt

## Purpose
A `DocumentsProvider` that exposes the desktop's filesystem to Android's document picker / storage UI. It presents the remote session as a virtual "XIntent Desktop" folder: reading a document triggers a remote `fs.PickFile`, and writing a document uploads the bytes back to the session as an XBLOB broadcast. Two concrete providers are defined, differing only in the `holdOpenForWrite` flag.

## Role in the architecture
Makes the X session appear as a normal Android storage location. This is how "open a file from the desktop" and "save to the desktop" integrate with the system Files UI and `ACTION_OPEN_DOCUMENT`/`ACTION_CREATE_DOCUMENT`. Reads flow through `XIntentDispatcher.sendPickFileIntent` (remote pick), writes flow through `XIntentDispatcher.sendXBlobBroadcast` (XBLOB broadcast back to the session). The document ids map to files under the app's `cacheDir`.

## Key exports / API
- `abstract class BaseXIntentDocumentsProvider(rootId, rootTitle, rootSummary, defaultHoldOpenForWrite) : DocumentsProvider`
- `queryRoots`: single root with flags `FLAG_SUPPORTS_CREATE | FLAG_SUPPORTS_RECENTS | FLAG_SUPPORTS_SEARCH`, mime types `*/* image/* video/* audio/* application/*`, icon `R.mipmap.ic_launcher`.
- `queryDocument`: `DOC_ID_ROOT` ("root") row, or a `cacheDir/<documentId>` file row (supports write/delete).
- `queryChildDocuments`: lists `cacheDir` entries prefixed `blob_` or `picked_`, stripping the prefix from display names.
- `createDocument(parentDocumentId, mimeType, displayName)`: creates `cacheDir/blob_<millis>_<displayName>`, returns that name as the doc id.
- `openDocument(documentId, mode, signal)`:
  - read of an empty file → `populateDocumentFromRemotePick` (remote fs.PickFile, writes file bytes or replacement text).
  - write mode → `createWriteWatcherPipe`: returns the write side of a pipe; a background thread copies the read side into the file, then base64-encodes it and fires `sys.BroadcastXBlob` (blobId = `millis & 0xFFFFFFFF`).
  - else opens read-only.
- Concrete classes:
  - `class XIntentDocumentsProvider` — rootId `xintent_desktop_standard`, title "XIntent Desktop", summary "fs.PickFile (Standard / Read-Only)", `defaultHoldOpenForWrite = false`.
  - `class XIntentHoldOpenDocumentsProvider` — rootId `xintent_desktop_hold_open`, title "XIntent Desktop (Hold Open)", summary "fs.PickFile (holdOpenForWrite = true)", `defaultHoldOpenForWrite = true`.

## Dependencies
- Imports: `android.database.Cursor`/`MatrixCursor`, `android.os.CancellationSignal`/`ParcelFileDescriptor`, `android.provider.DocumentsContract`/`DocumentsProvider`, `android.util.Base64/Log`, `kotlinx.coroutines.runBlocking`, `config.XIntentPreferences`, `protocol.XIntentProtocolParser`, `java.io.File`/`FileOutputStream`; app classes `XIntentDispatcher`, `XIntentCatalogParser`.
- Used by: `AndroidManifest.xml` — registered as two `<provider>`s with authorities `org.xintent.flammenwerfer.documents` (standard) and `org.xintent.flammenwerfer.documents.holdopen` (hold-open), both `exported`, `grantUriPermissions`, `permission="android.permission.MANAGE_DOCUMENTS"`, intent-filter `android.content.action.DOCUMENTS_PROVIDER`.

## Notes
- The write path is a one-shot broadcast: the background thread reads the whole file into memory (`file.readBytes()`), so very large saves are not streamed.
- `sys.BroadcastXBlob` is sent with `type="*/*"` regardless of the document's real mime type.
- `holdOpenForWrite` is the only behavioral difference between the two providers; it is passed through to `sendPickFileIntent` on the read path.
- Document ids are file names in `cacheDir`; the `blob_`/`picked_` prefixes determine what shows up as children.
