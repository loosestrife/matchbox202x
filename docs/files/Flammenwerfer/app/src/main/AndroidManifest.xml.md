# Flammenwerfer/app/src/main/AndroidManifest.xml

## Purpose
The Android application manifest for Flammenwerfer. It declares the app's permissions, the `<application>` configuration, and every activity, provider, and service the app exposes — the surfaces through which the phone is "hung" off the X session.

## Role in the architecture
This is the component wiring for the Android bridge app: it registers the UI activities (launcher, XIntent Web Card display, incoming data transfer, media playback, send-to, process-text), the two `DocumentsProvider`s that expose phone files to the "XIntent Desktop" SAF namespace, the TTS engine service that makes the phone a `ui.TextToSpeech` sink, and the `mediaPlayback` foreground service for XAUDIO. Together these are how the app advertises capabilities (ui.Copy, ui.Paste, ui.TextToSpeech, fs.*, xhtml.*, sys.LiveMigrate, XAudioSink) to the session.

## Key exports / API
- Permissions: `INTERNET`, `WAKE_LOCK`, `CHANGE_WIFI_STATE`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `POST_NOTIFICATIONS`
- `<application>` attributes: `allowBackup=true`, `dataExtractionRules=@xml/data_extraction_rules`, `fullBackupContent=@xml/backup_rules`, `icon=@mipmap/ic_launcher`, `label=@string/app_name`, `roundIcon=@mipmap/ic_launcher_round`, `supportsRtl=true`, `networkSecurityConfig=@xml/network_security_config`, `theme=@style/Theme.Flammenwerfer`
- Activities:
  - `.MainActivity` — exported, `MAIN`/`LAUNCHER` intent filter (app launcher)
  - `.CardsActivity` — exported, label "XIntent Web Card" (displays XHTML cards in a WebView)
  - `.DataTransferActivity` — not exported, label "Incoming Data Transfer", `launchMode="singleTop"` (receiver screen for files the desktop sends via `ui.Copy` / `fs.SendTo`)
  - `.ProcessTextActivity` — not exported, `Theme.ProcessTextTranslucent` (text-processing action target)
  - `.PlayMediaActivity` — exported, label "XIntent Play On...", `VIEW` + `SEND` intent filters for `video/*` and `audio/*`
  - `.SendIntentActivity` — exported, label "Flammenwerfer Send To", `GET_CONTENT` ("XIntent Desktop (Pick)"), `SEND`, `SEND_MULTIPLE` intent filters for `*/*`
- Providers:
  - `androidx.core.content.FileProvider` — authority `org.xintent.flammenwerfer.fileprovider`, not exported, `grantUriPermissions=true`, meta-data `android.support.FILE_PROVIDER_PATHS` → `@xml/file_paths`
  - `.XIntentDocumentsProvider` — authority `org.xintent.flammenwerfer.documents`, exported, `label="XIntent Desktop"`, `permission=android.permission.MANAGE_DOCUMENTS`, `DOCUMENTS_PROVIDER` intent filter
  - `.XIntentHoldOpenDocumentsProvider` — authority `org.xintent.flammenwerfer.documents.holdopen`, exported, `label="XIntent Desktop (Hold Open)"`, `permission=android.permission.MANAGE_DOCUMENTS`, `DOCUMENTS_PROVIDER` intent filter
- Services:
  - `.XIntentTextToSpeechService` — exported, `label="XIntent Desktop TTS"`, `permission=android.permission.BIND_TTS_SERVICE`, `TTS_SERVICE` intent filter
  - `.XIntentCardService` — not exported, `foregroundServiceType="mediaPlayback"`
- Activity-aliases (all → `.ProcessTextActivity`, exported, `PROCESS_TEXT` for `text/plain`): `.ProcessTextAction3`, `.ProcessTextAction2`, `.ProcessTextAction1`

## Dependencies
- Imports (resources): `@xml/data_extraction_rules`, `@xml/backup_rules`, `@xml/network_security_config`, `@xml/file_paths`, `@mipmap/ic_launcher`, `@mipmap/ic_launcher_round`, `@string/app_name`, `@style/Theme.Flammenwerfer`, `@style/Theme.ProcessTextTranslucent`.
- Imports (Kotlin): `.MainActivity`, `.CardsActivity`, `.DataTransferActivity`, `.ProcessTextActivity`, `.PlayMediaActivity`, `.SendIntentActivity`, `.XIntentDocumentsProvider`, `.XIntentHoldOpenDocumentsProvider`, `.XIntentTextToSpeechService`, `.XIntentCardService` (all in `app/src/main/java/org/xintent/flammenwerfer/`).
- Used by: the Android build system (merged into the final APK); the entries are the contract between the OS and the app's components.

## Notes
- Two `DocumentsProvider`s ("XIntent Desktop" and "XIntent Desktop (Hold Open)") implement the SAF documents protocol so the phone's files appear as a folder in the X session's file pickers; the hold-open variant keeps the picker session alive.
- `XIntentTextToSpeechService` is a full TTS engine (`BIND_TTS_SERVICE`) — the phone is advertised as a `ui.TextToSpeech` / `XAudioSink` capability to the session, not just a player.
- The three `ProcessTextAction` aliases exist so the app can register multiple distinct "XIntent Action N" text actions against the same underlying activity; the manifest comments them as defined in reverse order "due to a binder mistake" — preserve that ordering if editing.
- `PlayMediaActivity` is reachable as a `VIEW`/`SEND` target for all audio/video, i.e. it is the "Play On..." chooser entry point for XAUDIO playback.
- `DataTransferActivity` is the internal destination for incoming desktop→phone data transfers: `IncomingTransferManager` posts a notification whose action starts it (with the transfer extras and `FLAG_ACTIVITY_CLEAR_TOP`), and `singleTop` + its `onNewIntent` re-deliver a newer transfer to the already-open screen; it is not exported, so only the app can launch it.
