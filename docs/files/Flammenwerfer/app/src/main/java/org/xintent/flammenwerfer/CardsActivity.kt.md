# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsActivity.kt

## Purpose
Activity that renders a desktop "web card" (XHtml card) served by the Matchbox bridge in an Android WebView. Hosts the card page with an injected JS bridge and locally executes XAudio playback, TTS, clipboard, and file-pick/save intents, plus card "pinning" (background service) and live migration. Since Flammenwerfer can be connected to multiple bridges at once, this activity carries a per-card *origin bridge* (`BridgeConfig`): the card page is served from, and its intents originate on, the specific bridge the card was launched from — not necessarily the primary bridge.

## Role in the architecture
The primary surface where a desktop X-session HTML card runs on the phone. The injected `XIntentNative` JS bridge (`XIntentJSBridge`) routes intents from the card page into this activity's `triggerLocal*` methods, which fan out to `LocalAudioPlayer`, Android `TextToSpeech`, the system clipboard, and the document-picker/save flows in `CardsWebViewSupport`. It is the singleton anchor (`companion instance`) that `XIntentDispatcher` and `XIntentJSBridge` use to deliver incoming migrated cards, XAudio frames, and migration results. Pinning promotes the card to the `XIntentCardService` foreground service so it can keep running with the screen off.

Multi-bridge: `onCreate` resolves the card's origin bridge via `BridgeRegistry.resolveBridgeByIdOrUrl(applicationContext, EXTRA_BRIDGE_ID, EXTRA_BRIDGE_URL)` into `originBridge`, which (a) becomes the base URL the card page is fetched from (`CardScreen(bridgeBaseUrl = resolvedBridge.normalizedUrl)` → `buildCardUrl`) and (b) is read by `XIntentJSBridge` (`getOriginBridgeName`, `shouldRouteCrossBridge`, `dispatchCrossBridgeIntent`) as the *origin* end of the bridge pair, so the card's cross-bridge intents are NATted and dispatched on the right bridges. `openIncomingMigratedCard` can also re-home the activity onto a different bridge (e.g. a card migrated in from another bus), updating `originBridge` in place.

## Key exports / API
- `CardsActivity` companion: `instance` (singleton for out-of-band dispatch), intent extras `EXTRA_APP_NAME` / `EXTRA_CARD_NAME` / `EXTRA_CARD_WIN` / `EXTRA_HYDRATE_BLOB` / `EXTRA_BRIDGE_ID` / `EXTRA_BRIDGE_URL` (per-card origin bridge identity), and `loadXIntentJs(context)` (delegates to `CardsWebViewSupport`).
- `originBridge: BridgeConfig?` — the card's origin bridge; set in `onCreate` and updated by `openIncomingMigratedCard`, read by `XIntentJSBridge` for cross-bridge routing.
- `onCreate`: sets `instance`, creates `TextToSpeech` (Locale.US) and `LocalAudioPlayer` (callback → `dispatchJsXAudioResponse`), reads the extras, resolves the origin bridge with `BridgeRegistry.resolveBridgeByIdOrUrl(applicationContext, EXTRA_BRIDGE_ID, EXTRA_BRIDGE_URL)` (by id → by URL → synthesized from the URL → primary bridge fallback) into `originBridge`, and renders `CardScreen(bridgeBaseUrl = resolvedBridge.normalizedUrl, ...)`.
- `openIncomingMigratedCard(appName, cardName, cardWin, hydrateBlob, bridge: BridgeConfig? = null)`: resolves the origin as `bridge ?: originBridge ?: XIntentPreferences.getPrimaryBridge(...)` (and stores it as `originBridge`), builds the card URL against `resolvedBridge.normalizedUrl`, stashes `pendingCardUrl`, and loads it into the WebView — called from `XIntentDispatcher` for incoming `xhtml.LoadCard` / migration, which passes the bridge the card arrived on.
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
- Imports: `LocalAudioPlayer`, `BridgeConfig`, `BridgeRegistry`, `XIntentPreferences`, `XIntentLogManager`, `FlammenwerferTheme` (internal); framework: `TextToSpeech`, `WebView`, ActivityResult launchers, `Base64`.
- References (same package): `CardsWebViewSupport` (URL build, TTS/copy/paste, save-write), `XIntentCardService` (pin service), `XIntentJSBridge` (via `CardsWebViewSupport`).
- Used by: `MainActivity` (web-cards picker starts it with `EXTRA_APP_NAME`/`EXTRA_CARD_NAME` plus `EXTRA_BRIDGE_ID`/`EXTRA_BRIDGE_URL` from the selected bridge), `XIntentDispatcher` (`CardsActivity.instance?.triggerLocalAudioPlay`, `openIncomingMigratedCard(..., resolvedBridge)`; also launches the activity with `EXTRA_BRIDGE_ID`/`EXTRA_BRIDGE_URL` extras when no instance is active), `XIntentCardService` (notification tap → `EXTRA_APP_NAME`/`EXTRA_CARD_NAME` only, so the origin resolves to the primary bridge), `XIntentJSBridge` (`triggerLiveMigrate`, `handleCardMigrated`, plus `originBridge`/`getOriginBridgeName`-side cross-bridge routing), `CardsWebViewSupport.CardScreen` (host composable).

## Notes
- `triggerLocalPickFile` / `triggerLocalSendTo` block the calling (JS bridge) thread on a `CountDownLatch` — they must never be invoked on the main thread.
- The activity is `exported="true"` in the manifest with no intent filter; it is started internally.
- Pinning requires the user to grant `POST_NOTIFICATIONS` and ignore-battery-optimization; the foreground service type is `mediaPlayback` (declared in the manifest).
- `triggerLiveMigrate` hardcodes the `cool-xhtml-runtime` app suffix when no target is given.
- `originBridge` is the single source of truth for "which bus this card lives on": the card page URL is built from `originBridge.normalizedUrl` (via `bridgeBaseUrl`), and `XIntentJSBridge.shouldRouteCrossBridge`/`dispatchCrossBridgeIntent` compare the intent's target bridge against it. Cards launched without `EXTRA_BRIDGE_ID`/`EXTRA_BRIDGE_URL` (e.g. from the pinned-card notification) fall back through `BridgeRegistry` to the primary bridge.
- When `openIncomingMigratedCard` re-homes the activity onto a different bridge, the *same* WebView/`XIntentJSBridge` instance is reused — the origin for all subsequent cross-bridge intent decisions silently switches to the new bridge, and the card page is reloaded from the new bridge's card URL.
