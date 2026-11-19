# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentJSBridge.kt

## Purpose
The `@JavascriptInterface` object exposed to WebView pages as `window.XIntentNative`. It is the JS→Kotlin side of the card bridge: web cards (XHtml cards running in Flammenwerfer) call these methods to read routing preferences, trigger local Android actions (audio, TTS, clipboard, file pick/save, live migration), fetch capability tags, and post intents.

## Role in the architecture
Pairs with `assets/xintent_bridge.js` (the JS side installed as `window.xintent`/`window.xaudio`/`window.xhtml`). The JS library decides per-intent routing (local vs remote) by asking this bridge for the current routing mode (`getAudioRoutingMode`, etc.); if local, it calls `handleLocal*` methods which forward to `CardsActivity.triggerLocal*` handlers. `fetchApiTagsJson` and `postIntent` give web cards direct access to the session's `/api/tags` and intent POST surface, so a card can act as a full XINTENT client from JavaScript without native recompile.

## Key exports / API
- `class XIntentJSBridge(private val activity: CardsActivity)` — all public methods are `@JavascriptInterface`:
  - Preferences/routing getters: `getDefaultRemoteDevice`, `getAudioRoutingMode`, `getTtsRoutingMode`, `getClipboardRoutingMode`, `getFsRoutingMode`, `isLocalAudioEnabled`, `isLocalTtsEnabled`, `isLocalClipboardEnabled` (== `doLocalClipboardCapture`), `isLocalFsEnabled` (== `doLocalFsCapture`).
  - Local action handlers (forward to `CardsActivity`): `handleLocalAudioPlay(jsonPayload)`, `handleLocalPrefetch(jsonPayload)`, `handleLocalAudioControl(jsonPayload)`, `handleLocalTts(jsonPayload)`, `handleLocalCopy(jsonPayload)`, `handleLocalPaste()`, `handleLocalPickFile(jsonPayload)`, `handleLocalSendTo(jsonPayload)`, `handleLocalSaveAs(jsonPayload)` (alias of SendTo), `handleLiveMigrate(targetApp)`, `onCardMigrated()`.
  - `logMessage(msg)`: appends to `XIntentLogManager`.
  - `fetchApiTagsJson()`: `runBlocking` GET of `/api/tags` via `XIntentCatalogParser.fetchApiTags`; returns raw JSON string or `{}`.
  - `postIntent(namespace, action, appName, jsonPayload)`: `runBlocking` `XIntentDispatcher.sendTextProcessIntent`; returns the response body.

## Dependencies
- Imports: `android.webkit.JavascriptInterface`, `kotlinx.coroutines.runBlocking`, `config.XIntentPreferences`, `core.XIntentLogManager`; app classes `CardsActivity`, `XIntentCatalogParser`, `XIntentDispatcher`.
- Used by: `CardsWebViewSupport.kt` (registered via `addJavascriptInterface(XIntentJSBridge(activity), "XIntentNative")`, line ~208); kept from R8/ProGuard stripping by `app/src/main/keepRules/rules.keep` (`-keep class org.xintent.flammenwerfer.XIntentJSBridge`).

## Notes
- `postIntent` and `fetchApiTagsJson` use `runBlocking` — they block the JS bridge thread, which is acceptable because WebView calls `@JavascriptInterface` methods off the main thread, but long network calls can stall other JS calls.
- The JS side references these exact method names via `callNative(methodName, arg)` in `xintent_bridge.js`; renaming a method breaks web cards silently (JS gets `undefined` and falls back to remote routing).
- `handleLocalSaveAs` intentionally maps to the same `triggerLocalSendTo` path as `handleLocalSendTo`.
