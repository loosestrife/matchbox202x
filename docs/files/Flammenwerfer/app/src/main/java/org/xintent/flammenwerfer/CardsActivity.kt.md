# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsActivity.kt

## Purpose
Activity that renders a desktop "web card" (XHtml card) served by the Matchbox bridge in an Android WebView. Hosts the card page with an injected JS bridge and locally executes XAudio playback, TTS, clipboard, and file-pick/save intents, plus card "pinning" (background service) and live migration.

## Role in the architecture
The primary surface where a desktop X-session HTML card runs on the phone. The injected `XIntentNative` JS bridge (`XIntentJSBridge`) routes intents from the card page into this activity's `triggerLocal*` methods, which fan out to `LocalAudioPlayer`, Android `TextToSpeech`, the system clipboard, and the document-picker/save flows in `CardsWebViewSupport`. It is the singleton anchor (`companion instance`) that `XIntentDispatcher` and `XIntentJSBridge` use to deliver incoming migrated cards, XAudio frames, and migration results. Pinning promotes the card to the `XIntentCardService` foreground service so it can keep running with the screen off.

## Key exports / API
- `CardsActivity` companion: `instance` (singleton for out-of-band dispatch), intent extras `EXTRA_APP_NAME` / `EXTRA_CARD_NAME` / `EXTRA_CARD_WIN` / `EXTRA_HYDRATE_BLOB`, and `loadXIntentJs(context)` (delegates to `CardsWebViewSupport`).
- `onCreate`: sets `instance`, creates `TextToSpeech` (Locale.US) and `LocalAudioPlayer` (callback → `dispatchJsXAudioResponse`), reads the extras, and renders `CardScreen`.
- `openIncomingMigratedCard(appName, cardName, cardWin, hydrateBlob)`: builds the card URL, stashes `pendingCardUrl`, loads it into the WebView — called from `XIntentDispatcher` for incoming `xhtml.LoadCard` / migration.
- `togglePinCard(pinned)`: toggles `isPinned`, requests `POST_NOTIFICATIONS` (T+) and battery-optimization exemption, starts/stops the `XIntentCardService` foreground service (`ACTION_START_PINNED` / `ACTION_STOP_PINNED`), and keeps WebView timers running while pinned.
- `dispatchJsXAudioResponse(responseJson)`: pushes an XAudio response frame into the WebView via `CardsWebViewSupport.evaluateXAudioFrame`.
- `triggerLiveMigrate(targetApp?)`: stops local TTS/audio, then calls `window.xhtml.liveMigrate('<target>')` in the page; default target `<defaultRemoteDevice>:cool-xhtml-runtime`.
- `handleCardMigrated()`: un-pins (if pinned) and finishes the activity.
- `triggerLocalPrefetch` / `triggerLocalAudioPlay` / `triggerLocalAudioControl`: delegate to `LocalAudioPlayer` (xaudio intents).
- `triggerLocalTts` / `triggerLocalCopy` / `triggerLocalPaste`: delegate to `CardsWebViewSupport` (ui.TextToSpeech / ui.Copy / ui.Paste).
- `triggerLocalPickFile(jsonPayload?)`: `ACTION_OPEN_DOCUMENT` with `Accept` MIME handling; blocks on a `CountDownLatch` until the result and returns an `fs.PickFileResponse` JSON.
- `triggerLocalSendTo(jsonPayload)`: `ACTION_CREATE_DOCUMENT`; decodes the blob (base64 or text), writes via `CardsWebViewSupport.writeSavedDocumentUri`, blocks on a latch.
- Lifecycle: `onResume`/`onStart` resume the WebView; `onPause`/`onStop` only when not pinned; `onDestroy` releases TTS + audio player and clears `cardWebView`/`instance`.

## Dependencies
- Imports: `LocalAudioPlayer`, `XIntentPreferences`, `XIntentLogManager`, `FlammenwerferTheme` (internal); framework: `TextToSpeech`, `WebView`, ActivityResult launchers, `Base64`.
- References (same package): `CardsWebViewSupport` (URL build, TTS/copy/paste, save-write), `XIntentCardService` (pin service), `XIntentJSBridge` (via `CardsWebViewSupport`).
- Used by: `MainActivity` (starts it with `EXTRA_APP_NAME`/`EXTRA_CARD_NAME`), `XIntentDispatcher` (`CardsActivity.instance?.triggerLocalAudioPlay`, `openIncomingMigratedCard`), `XIntentJSBridge` (`triggerLiveMigrate`, `handleCardMigrated`), `CardsWebViewSupport.CardScreen` (host composable).

## Notes
- `triggerLocalPickFile` / `triggerLocalSendTo` block the calling (JS bridge) thread on a `CountDownLatch` — they must never be invoked on the main thread.
- The activity is `exported="true"` in the manifest with no intent filter; it is started internally.
- Pinning requires the user to grant `POST_NOTIFICATIONS` and ignore-battery-optimization; the foreground service type is `mediaPlayback` (declared in the manifest).
- `triggerLiveMigrate` hardcodes the `cool-xhtml-runtime` app suffix when no target is given.
