# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentActivity.kt

## Purpose
Compose-based "Flammenwerfer Send To" activity. It is the Android share-sheet entry point: it receives ACTION_GET_CONTENT / ACTION_OPEN_DOCUMENT (desktop file pick) and ACTION_SEND / ACTION_SEND_MULTIPLE (share text or file to the X session), and for share intents shows a picker of active `fs.SendTo` destinations discovered from the desktop's `/api/tags`.

## Role in the architecture
This is one of the two ways Flammenwerfer turns the phone into a source of files/text for the desktop session. GET_CONTENT turns the desktop into a file picker (the phone "opens" a file that actually lives on the desktop); SEND/SEND_MULTIPLE turns Android's share menu into a client of the desktop's `fs.SendTo`/`fs.SaveAs`/`media.Play` intents. All the work is delegated to `SendIntentController`, which in turn uses `XIntentDispatcher` and `XIntentCatalogParser` — this file is pure UI + lifecycle glue.

## Key exports / API
- `class SendIntentActivity : ComponentActivity()`
- `onCreate`: routes by intent action —
  - `GET_CONTENT` / `OPEN_DOCUMENT` → `SendIntentController.performGetContent(this)` then `finish()`.
  - `SEND` / `SEND_MULTIPLE` → extract `EXTRA_STREAM` URI + `EXTRA_TEXT`; if neither present, toast and finish; otherwise show `SendToTargetPickerScreen`.
- Composables (private): `SendToTargetPickerScreen` (top bar "Flammenwerfer Send To", file name/mime, target list with Refresh + Cancel; for media attachments with `supportsMediaPlay` targets offers "Send / Live" and "Transcode" buttons), `UploadProgressBox`, `LoadingDestinationsBox` ("Discovering active fs.SendTo destinations (/api/tags)..."), `DestinationListContent`.
- Intent filters (AndroidManifest.xml): `android.intent.action.GET_CONTENT` (label "XIntent Desktop (Pick)", `*/*`), `ACTION_SEND` and `ACTION_SEND_MULTIPLE` (label "Flammenwerfer Send To", `*/*`), all with category DEFAULT (GET_CONTENT also OPENABLE).

## Dependencies
- Imports: `androidx.activity.compose`, Compose UI (foundation/lazy/material3/runtime), `androidx.lifecycle.lifecycleScope`, `kotlinx.coroutines.launch`, `org.xintent.flammenwerfer.ui.theme.FlammenwerferTheme`; app classes `SendIntentController`, `XIntentClient.SendToTarget`.
- Used by: `AndroidManifest.xml` (registered exported activity with the three intent filters). No direct Kotlin references — it is launched by the Android system via intents.

## Notes
- Media attachments are detected by mime prefix `video/` or `audio/`; only then do the dual "Send / Live" (direct fs.SendTo) vs "Transcode" (media.Transcode → media.Play) buttons appear on targets that advertise media.Play.
- `performTextShare` is invoked from `onTargetSelected` with the chosen target's `appId`; file shares call `performUriShare`/`performTranscodedUriShare` with a progress callback that drives `uploadProgress`/`uploadStatusText`.
- The activity finishes itself after kicking off the (suspended) share work; the actual upload continues on the application context's dispatcher.
