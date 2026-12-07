# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsWebViewSupport.kt

## Purpose
Static helper object plus the `CardScreen` composable that hosts a configured WebView for a desktop web card. Provides bridge-JS injection, local TTS/clipboard/file handlers, and XAudio-frame delivery into the page.

## Role in the architecture
The WebView glue between the Android platform and the card page's JavaScript (the `xintent_bridge.js` asset, which defines `window.xaudio` / `window.xhtml`). It builds the card URL against the card's origin bridge base URL (falling back to the primary configured session URL), injects the `XIntentNative` JS bridge (`XIntentJSBridge`) at page start/finish, and turns platform results (picked file, saved document, clipboard, TTS, XAudio frames) into the JSON response shapes the card JS expects.

## Key exports / API
- `object CardsWebViewSupport`:
  - `loadXIntentJs(context)`: reads the `xintent_bridge.js` asset (empty string on failure).
  - `extractPickFileAcceptMime(jsonPayload)`: pulls `Accept` from a pick-file payload, default `*/*`.
  - `writeSavedDocumentUri(context, uri, bytes)`: writes bytes to a content `Uri`, returns ok/error JSON.
  - `evaluateXAudioFrame(webView, responseJson)`: invokes each `window.xaudio._wsListeners[i]` with the frame.
  - `handleLocalTts(ttsEngine, jsonPayload)`: speaks text via Android TTS (speed from `speed` / `rate` / `speechRate`), returns a `ui.TextToSpeechResponse` JSON (`controlWord: 2`, optional `txId`).
  - `handleLocalCopy` / `handleLocalPaste`: read/write the Android system clipboard, returning `ui.PasteResponse`-style JSON with a `blob` object.
  - `buildPickedFileResponse(context, uri)`: reads the picked `Uri` (name via `OpenableColumns`), returns an `fs.PickFileResponse` JSON with a text or base64 `blob` (`_dataType`).
  - `createConfiguredWebView(context, activity, jsBridgeScript, cardUrl)`: JS + DOM storage + file access + wide viewport + `MIXED_CONTENT_ALWAYS_ALLOW`; SSL errors are `proceed()`-ed; injects the `XIntentNative` JS interface; evaluates the bridge script in `onPageStarted`/`onPageFinished`; loads `activity.pendingCardUrl` (if set) else `cardUrl`.
  - `buildCardUrl(baseUrl, appName, cardName, cardWin?, hydrateBlob?)`: `<base>/apps/<app>/<card>` plus `cardWin` / `cardId` / `hydrateBlob` query params.
- `CardScreen(appName, cardName, onClose, modifier, cardWin?, hydrateBlob?, bridgeBaseUrl?)` composable: the card base URL is `bridgeBaseUrl` when non-blank else `XIntentPreferences.getServerUrl(context)` (feeds `buildCardUrl`, and `effectiveBaseUrl` is part of the `remember` key); top toolbar (Close / Settings / Pin / Migrate / Reload), an `app/card` label, and an `AndroidView` hosting the configured WebView.
- Private: `CardTopToolbar`.

## Dependencies
- Imports: `XIntentPreferences`, `XIntentLogManager` (internal); framework: `WebView`/`WebSettings`/`WebViewClient`, `TextToSpeech`, `ClipData`, `OpenableColumns`, `Base64`, Compose `AndroidView`.
- References (same package): `CardsActivity` (activity ref, `pendingCardUrl`), `XIntentJSBridge` (the `XIntentNative` interface).
- Used by: `CardsActivity` (all helpers + `loadXIntentJs` via its companion); `CardScreen` is composed in `CardsActivity.onCreate` with `bridgeBaseUrl = resolvedBridge.normalizedUrl` (the bridge resolved from the `EXTRA_BRIDGE_ID` / `EXTRA_BRIDGE_URL` intent extras), so card pages load from — and blob I/O in their WebView hits — the origin bridge.

## Notes
- Security: the WebView is deliberately insecure — SSL certificate errors are auto-proceeded, mixed content is always allowed, and file access is enabled. Fine for a trusted LAN bridge, but card pages can read local files.
- `createConfiguredWebView` passes `activity ?: CardsActivity()` — if `activity` is null it constructs a *new, unattached* `CardsActivity` to back the JS bridge (a latent bug if ever reached).
- The bridge JS is re-injected on both page start and page finish (to survive redirects/spinners).
- `handleLocalTts` sets a unique utterance ID `xintent_local_tts_<millis>`.
