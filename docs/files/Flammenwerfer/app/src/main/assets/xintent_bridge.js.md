# Flammenwerfer/app/src/main/assets/xintent_bridge.js

## Purpose
The JavaScript runtime library injected into every web card (XHtml card) running in Flammenwerfer's WebView. It installs `window.xintent` (intent sending + multipart parsing), `window.xaudio` (XAudio sink controls), and `window.xhtml` (card session / live-migration helpers), and routes intents either locally through the `window.XIntentNative` JS bridge or remotely to the session's HTTP intent endpoint.

## Role in the architecture
This is the JS half of the card bridge; the Kotlin half is `XIntentJSBridge` (registered as `window.XIntentNative` in `CardsWebViewSupport`). Cards written in plain HTML/JS can now participate in the XINTENT protocol — send intents to any app on the session, play audio through the phone's XAudio sink, and live-migrate themselves between hosts — without compiling Kotlin. It is loaded as an asset (`CardsWebViewSupport.loadXIntentJs` reads `assets/xintent_bridge.js`) and `evaluateJavascript`'d into each WebView on page load.

## Key exports / API
- IIFE, guarded: no-ops if `window.xintent.intent` and `window.xaudio` already exist.
- Internal helpers: `callNative(methodName, arg)` → `window.XIntentNative[...]`; `logNative` (console + native `logMessage`); `getRoutingMode` (native mode getter with legacy boolean fallback); `parseHeaderLines`.
- `LOCAL_INTENT_SPECS` + `resolveIntentRouting`: per-intent local/remote routing for `xaudio.PlaySoundBlob`, `xaudio.PlayStream`, `xaudio.ControlStream`, `ui.TextToSpeech`, `ui.Copy`, `ui.Paste`, `fs.SendTo`, `fs.SaveAs` (each maps a mode getter, local/remote mode names, and a `handleLocal*` native function). `fs.PickFile` is special-cased (local when in `doLocalFsCapture` mode, when target is `flammenwerfer-phone`, or when a native bridge exists and mode is not explicitly remote).
- `window.xintent`:
  - `SYN=1`, `FIN=2`, `SYN_FIN=3` channel-control bits.
  - `getAudioMode`/`getTtsMode`/`getClipboardMode`/`getFsMode` (native routing mode, legacy-flag fallback to `doLocal*Capture`), `getDefaultRemoteDevice` (native, fallback `user-desktop`).
  - `getTags()`: native `fetchApiTagsJson` else `fetch('/api/tags')`.
  - `intent(intentName, payload, targetApp)`: resolves routing; if not handled locally, POSTs to `/intent/<namespace>/<action>?app=<app>` with `buildIntentHeaders` (`Content-Type`, `Accept`, `X-Forwarded-By: flammenwerfer-web-card`, `X-Card-Window` from `window.xhtml.cardWin`, `X-Tx-Id`, `X-Channel-Control` SYN/FIN from `controlWord`, passthrough `payload.headers`, `Connection`) and body `{...payload, intent, app}` (controlWord defaults to 1 for xaudio intents or when `Accept` is set). Returns the `Response` with `attachResponseHelpers` (`readMultipartStream`, `parseMultipart`).
  - Multipart parsing: `parseMultipartArrayBuffer` (binary-safe, boundary = first line containing `MatchboxFrameBoundary`), `parseMultipartResponse` (text), `readMultipartStream` (streaming reader with `onFrame`, exposing `getBytesReceived`/`getChunkCount` metrics on the response and `window.xintent.lastStreamMetrics`).
- `window.xaudio`:
  - `connectXAudioWs(onFrameHandler, sinkName)`: WebSocket to `ws(s)://<host>/xaudio?XAudioSink=<sink>` with protocol `message-http` (default sink `user-desktop-speakers`); frames parsed by `parseWsEventFrame` and fanned out to `_wsListeners`.
  - `XAudioPlay(cookieOrOptions, seqnum, sample)`: local mode → `handleLocalAudioPlay`; else sends `xaudio.PlaySoundBlob` over the XAudio WebSocket (returns `{status:200, queued:true, via:'websocket'}`), falling back to `window.xintent.intent`.
  - `prefetchSoundBlob`, `controlStream` (default command `stop`), `seekStream`: built on `window.xintent.intent` (local prefetch via `handleLocalPrefetch`).
- `window.xhtml`:
  - State: `cardWin`, `cardApp`, `cardId`, `heldBlobs`, `softLinkedBlobs`, `openChannels`, `onfreeze`/`onthaw` hooks.
  - `ensureCardSession()`: derives app/card from `/apps/<app>/<card>` pathname, POSTs `/api/card-session` → `cardWin`.
  - `serializeState()`: snapshot of localStorage/sessionStorage, form inputs, scroll position, held/soft-linked blobs, open channels (txId/intent/app), and `onfreeze()` custom state (version `0.1`).
  - `liveMigrate(targetApp, options)`: PUTs the snapshot to `/blobs` (name `<app>-<card>.xhtml-snapshot.json`), then sends `xhtml.LiveMigrate` with `cardApp`/`cardId`/`oldCardWin`/`dataBlob`/`controlWord:1`, parses the multipart response, and calls native `onCardMigrated`.

## Dependencies
- No module imports (plain browser JS asset). Native side: `XIntentJSBridge` methods `getDefaultRemoteDevice`, `getAudioRoutingMode`, `getTtsRoutingMode`, `getClipboardRoutingMode`, `getFsRoutingMode`, `isLocalAudioEnabled`, `isLocalTtsEnabled`, `isLocalClipboardEnabled`, `isLocalFsEnabled`, `handleLocalAudioPlay`, `handleLocalPrefetch`, `handleLocalAudioControl`, `handleLocalTts`, `handleLocalCopy`, `handleLocalPaste`, `handleLocalPickFile`, `handleLocalSendTo`, `handleLiveMigrate`, `onCardMigrated`, `logMessage`, `fetchApiTagsJson`.
- Used by: `CardsWebViewSupport.kt` (`loadXIntentJs` reads this asset; script is `evaluateJavascript`'d into the WebView and `XIntentJSBridge` is registered as `XIntentNative`); exercised by web cards and `CardsActivity`'s audio frame dispatch (`evaluateXAudioFrame` iterates `window.xaudio._wsListeners`).

## Notes
- Routing decision is per-intent and per-session-preference: e.g. audio mode `doLocalAudioCapture` plays on the phone speaker, `doRemoteAudioCapture` targets the default remote device, and `normal` mode targets the `app` field of the payload.
- All remote intent POSTs are relative (`/intent/...`, `/api/tags`, `/api/card-session`, `/blobs`) — cards are served from the session's own origin, so the session server is the implicit target; `X-Card-Window` ties the request back to the card's window.
- `XAudioPlay` over WebSocket is fire-and-forget with `queued:true`; actual playback results arrive as WS frames to `_wsListeners`.
- `parseWsEventFrame` handles both raw JSON frames and multipart frames (detects `Content-Type:` / `MatchboxFrameBoundary` in the text), merging a second part as a `blob` field — mirroring the rule that XBlobs ride in message blob fields.
