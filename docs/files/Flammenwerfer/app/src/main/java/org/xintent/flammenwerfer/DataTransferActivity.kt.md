# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/DataTransferActivity.kt

## Purpose
The Compose UI screen for incoming data transfers (the "Incoming Data Transfer" screen). It is launched from the notification posted by `IncomingTransferManager`, shows a summary of the incoming file (name, MIME, size, XBlob id, text preview) plus download progress, and offers Save / Share / Copy / Dismiss actions.

## Role in the architecture
Terminal of the incoming-transfer pipeline: `XIntentDispatcher` queues the request, `IncomingTransferManager` posts the notification, and this activity is where the user actually receives the file. It never talks to the session directly — every fetch, save, share, or clipboard operation is delegated to `IncomingTransferManager` suspend functions, and all UI state is derived from the single `IncomingTransferRequest` resolved out of the launch intent. Declared in `AndroidManifest.xml` as non-exported with `launchMode="singleTop"`, so notification taps and `onNewIntent` re-delivery both land on this screen.

## Key exports / API
- `class DataTransferActivity : ComponentActivity`
  - `activeRequest: IncomingTransferRequest?` (Compose `mutableStateOf`).
  - `onCreate`: `enableEdgeToEdge()`; `activeRequest = IncomingTransferManager.resolveFromIntent(applicationContext, intent)` — on `null`, toasts "No incoming data transfer found" and `finish()`es; otherwise `setContent { FlammenwerferTheme { DataTransferScreen(request, onLaunchShareChooser, onClose = { finish() }) } }`. `onLaunchShareChooser` starts the chooser intent and toasts "No app available to share this content" on `ActivityNotFoundException` (returns `false` so the screen can report it).
  - `onNewIntent(intent)`: `setIntent(intent)` and re-resolves via `resolveFromIntent`, swapping in a newer request (singleTop re-delivery from a fresh notification).
- `@OptIn(ExperimentalMaterial3Api::class) @Composable fun DataTransferScreen(request, onLaunchShareChooser: (Intent) -> Boolean, onClose: () -> Unit)`:
  - All state is `remember(request.transferId)`-keyed: `displayName`, `displayMime`, `displaySize` (long), `textPreview` (inline text truncated to 600 chars), `cachedFile` (the request's `cachedFilePath` if the file exists), `isBusy`, `progress: Float?`, `statusMessage`, `errorMessage`.
  - `ensureMaterialized(): File?` (private suspend): returns the cached file if present; else sets busy/status "Downloading data from bridge..." and calls `materializeTransfer` with a progress callback that maps bytes read/total (falling back to `effectiveSizeBytes`) to a `Downloading... <read> / <total> (<pct>%)` status (posted on `Dispatchers.Main`); re-syncs name/MIME/size from the request afterwards; on failure sets `errorMessage = "Failed to fetch transfer data from <serverUrl>"`; on success caches the file and fills `textPreview` via `readTextPreview` when blank.
  - `LaunchedEffect(request.transferId)`: auto-materializes on open when there is no cached file, the MIME is text, and `effectiveSizeBytes <= 65536`, so small text transfers show a preview without a button tap.
  - `saveDocumentLauncher` (`ActivityResultContracts.StartActivityForResult`): on cancel → status "Save cancelled"; on `RESULT_OK` with a `Uri` → `ensureMaterialized()`, then `saveTransferToUri`; success → "Saved <name>", log `[<intentName> 💾] Saved <name> to Android storage`, toast, `onClose()`; failure → error "Failed to write <name> to chosen location".
  - Layout: `Scaffold` + `TopAppBar` (title "Incoming Data Transfer", subtitle = `request.intentName`, `primaryContainer` colors) over a vertically scrollable column: `TransferSummaryCard`, conditional `TransferStatusCard`, a "Choose an action:" label, and four full-width buttons, all disabled while `isBusy`:
    - **Save** — materialize, then launch `buildCreateDocumentIntent(request)` through `saveDocumentLauncher` ("Choose where to save <name>..."); launch failure → error "Unable to open Android file saver".
    - **Share** — materialize, `buildShareChooserIntent`, log `[<intentName> 📤] Opening Android share sheet for <name>`, `onLaunchShareChooser(chooserIntent)`; `false` → error "No Android share handler available".
    - **Copy** — materialize, `copyTransferToClipboard`; status/toast show its summary; exception → error "Failed to copy to clipboard".
    - **Dismiss** (outlined) — `dismissTransfer(context, request)` then `onClose()`.
- `private @Composable TransferSummaryCard(fileName, mimeType, sizeBytes, dataBlobHex, textPreview)`: `surfaceVariant` card with bold file name, a row of `Type: <mime>` + formatted size, an `XBlob: <hex>` monospace label when a blob id is present, and a nested `surface` card with the text preview (monospace) when present.
- `private @Composable TransferStatusCard(isBusy, progress, statusMessage, errorMessage)`: `errorContainer` card on error else `secondaryContainer`; 20 dp `CircularProgressIndicator` while busy; determinate `LinearProgressIndicator` when `progress != null` else indeterminate; shows `errorMessage ?: statusMessage`.

## Dependencies
- Imports: `android.content.{ActivityNotFoundException, Intent}`, `android.os.Bundle`, `android.widget.Toast`, `androidx.activity.{ComponentActivity, enableEdgeToEdge}`, `androidx.activity.compose.{rememberLauncherForActivityResult, setContent}`, `androidx.activity.result.contract.ActivityResultContracts`, `androidx.compose.foundation.layout.*` + scroll state, `androidx.compose.material3.*`, `androidx.compose.runtime.*`, `androidx.compose.ui.{Alignment, Modifier, platform.LocalContext, text.font.*, unit.dp}`, `kotlinx.coroutines.{Dispatchers, launch, withContext}`, `java.io.File`.
- Same module: `IncomingTransferManager` (+ `IncomingTransferRequest`) — all transfer operations; `core.XIntentLogManager` (save/share log lines); `ui.theme.FlammenwerferTheme`.
- Used by: `AndroidManifest.xml` (`.DataTransferActivity`, non-exported, `singleTop`), `IncomingTransferManager.buildActivityIntent` (notification `PendingIntent` target), `DataTransferInstrumentedTest` (launched via `ActivityScenario`).

## Notes
- Because every state slot is keyed on `request.transferId`, an `onNewIntent` that swaps in a different transfer resets the screen's state rather than mixing the two transfers' metadata/progress.
- The activity itself does no I/O: downloads, disk writes, clipboard, and share intents all go through `IncomingTransferManager` (which runs them on `Dispatchers.IO`/`Main`), keeping the Composable free of blocking work except the launched coroutines.
- Save goes through the standard Android SAF `ACTION_CREATE_DOCUMENT` flow (no storage permission needed); Share/Copy rely on the `FileProvider` authority `"<package name>.fileprovider"` declared in `AndroidManifest.xml`.
- Text transfers at or under 64 KiB are fetched automatically on open for the preview; larger or binary transfers only download when the user picks an action.
