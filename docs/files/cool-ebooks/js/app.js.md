# cool-ebooks/js/app.js

## Purpose
Bootstrap entry point for the cool-ebooks card. Ensures the platform XIntent bridge is loaded, connects the real-time XAudio WebSocket, and kicks off the rest of the app initialization.

## Role in the architecture
The glue between the static card (`index.html`) and the platform runtime. The card runs inside a runtime-injected webview (cool-xhtml-runtime on desktop, or Flammenwerfer's WebView on Android); `window.xintent`/`window.xaudio` are not guaranteed at parse time, so this module dynamically injects `/matchbox202x.js` (the bridge asset served by cool-http-bridge) before anything else runs. After the bridge is ready it opens the XAudio WebSocket (`window.xaudio.connectXAudioWs`) so audio stream frames can also arrive via WS (in addition to the HTTP multipart stream), recording each frame for debugging and feeding it to `handleXAudioFrame`.

## Key exports / API
No module exports (browser globals):
- `ensureXIntent()` — returns `window.xintent` if `window.xintent.readMultipartStream` exists; otherwise injects `<script src="/matchbox202x.js?t=<timestamp>">` and resolves with `window.xintent` on load/error.
- `initApp()` — on ready: (1) `ensureXIntent().then(...)` connects `window.xaudio.connectXAudioWs(frame => ...)` and routes frames to `handleXAudioFrame(frame, 'WebSocket')`; (2) calls `populateTagsOptions()` (js/tags.js), `restoreSavedState()` (js/reader.js), `setupReaderEventListeners()` (js/reader.js) — each guarded by `typeof ... === 'function'`.
- Startup: runs `initApp()` on `DOMContentLoaded` if the document is still loading, otherwise immediately.

## Dependencies
- Imports: none (no require/import statements); relies on globals from `js/debug.js` (`receivedStreamFrames`), `js/tts.js` (`handleXAudioFrame`), `js/tags.js` (`populateTagsOptions`), `js/reader.js` (`restoreSavedState`, `setupReaderEventListeners`).
- Used by: `cool-ebooks/index.html` (last `<script>` in the load order, so it runs after all other modules).

## Notes
- Load order in `index.html` matters: debug → tags → tts → reader → app; app.js is the only file that starts execution.
- The `?t=` cache-buster on `/matchbox202x.js` forces a fresh bridge fetch per page load.
- WebSocket frames and HTTP stream frames both funnel into the same `handleXAudioFrame`, so TTS playback confirmation is transport-agnostic.
