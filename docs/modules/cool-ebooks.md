# cool-ebooks — EPUB reader card with a double-buffered TTS pipeline

## Overview
cool-ebooks is a matchbox XHtml card (app id `org.xintent.cool-ebook`) that reads EPUB books aloud: it renders the book with epub.js and speaks the visible page through a "double-buffered" text-to-speech pipeline. Unlike cool-bible/cool-clips (X11 daemon services with an `exec` key), this is an HTML card hosted in the card runtime's webview, and it is the demo vehicle for the README's distributed-desktop scenario — the card running on the phone while the EPUB and the cool-tts engine live on the desktop. The TTS engine, the audio sink, and even the book itself are acquired through live service discovery and XIntents, so the same card targets the right services on whichever machine the user is on.

## Key files
- `cool-ebooks/matchbox.toml` — TPS manifest: registers app `org.xintent.cool-ebook`, the single HTML card `main` → `index.html`, and maps `fs.Open` to `invocation = "html"` (no `exec`; the runtime hosts the HTML and bridges intents to it).
- `cool-ebooks/index.html` — the card UI: `#viewer` epub.js container, file loading (`#file-input`, `#xintent-pick`), navigation (`#prev`/`#next`/`#page-input`/`#page-go`), TTS controls (`#chunk-size`, `#tts-play`, `#tts-stop`), target selectors, status/debug panel; loads CDN epubjs+jszip and the five local js files.
- `cool-ebooks/js/debug.js` — telemetry layer (loaded first): pipeline counters, `logDebug`/`updateTtsStatus`/`updateDebugMetrics`/`formatBytes` helpers, and the `window.coolEbooks` inspection object (`getDebugState()` etc.) used by live-migration tests.
- `cool-ebooks/js/tags.js` — live discovery: fetches `GET /api/tags`, rebuilds `#tts-app-select` (TTS engine providers of `ui.TextToSpeech`) and `#xaudio-node-select` (advertised `XAudioSink`/`XAudioNode` sinks); static HTML options are fallbacks only.
- `cool-ebooks/js/tts.js` — the double-buffered TTS pipeline: chunks page text (default 25 words), dispatches up to 3 chunks in flight as `ui.TextToSpeech` XIntents, ensures an XBlob for inline audio, streams WAV to the chosen XAudio sink via `XAudioPlay` with SYN/FIN control words and per-seqnum playback confirmation; owns auto-advance and end-of-book detection.
- `cool-ebooks/js/reader.js` — epub.js core: loads EPUB from local input or the `fs.PickFile` XIntent round trip (multipart binary/JSON-blob decode), paginated rendering and arrow-key navigation, position persistence in localStorage, and `getVisiblePageText()` extraction (CFI range → caret points → visible elements) consumed by tts.js.
- `cool-ebooks/js/app.js` — bootstrap (loaded last, the only file that starts execution): injects `/matchbox202x.js` to obtain `window.xintent`/`window.xaudio`, opens the XAudio WebSocket (frames funnel into `handleXAudioFrame` alongside the HTTP stream), then runs `populateTagsOptions()`, `restoreSavedState()`, `setupReaderEventListeners()`.

## Architecture / how it works
The card runtime (cool-xhtml-runtime on desktop, Flammenwerfer's WebView on Android) serves `index.html` in a webview; `app.js` dynamically injects the `/matchbox202x.js` bridge asset (served by cool-http-bridge) before anything else runs, since `window.xintent`/`window.xaudio` are not guaranteed at parse time. Books arrive via the local file picker or an `fs.PickFile` XIntent answered by a file picker — possibly on another machine — whose multipart response (binary part or JSON blob part) is decoded and persisted in localStorage, so a card restarted on any device resumes in place.

epub.js renders the book into `#viewer` (paginated flow, arrow-key flips, CFI-based jump-to-page). On play, `getVisiblePageText()` extracts the visible page text, `tts.js` chunks it and dispatches up to 3 chunks in flight to the selected engine (e.g. `cool-tts`) as `ui.TextToSpeech` intents with `Accept: audio/wav`; each response is parsed into an XBlob (inline base64 is wrapped via `xblob.XBlobCreate`), then streamed to the selected sink via `xaudio.XAudioPlay` honoring XChannel control words and sequence numbers. Playback confirmation frames (`XAudioPlayResponseV0`/`xaudio.PlaySoundBlobResponse`) arrive over the HTTP multipart master stream or the XAudio WebSocket, resolve the per-seqnum promises, and drive the debug counters. Auto-advance then flips the page (TTS stopped before, restarted after a 200 ms settle) until the same page text appears twice, which is treated as end-of-book.

## Run / build / test
- Launch: `matchbox202x launch --app cool-ebooks` — the card runtime reads `matchbox.toml`, serves `index.html` in a webview, and wires its intents through the session bus.
- No build step: static HTML + vanilla browser JS; epubjs and jszip load from CDN; no ports or env vars of its own (the card runs inside the runtime's webview).
- Prerequisites: a matchbox session with the card runtime/cool-http-bridge, plus services advertised on the session bus — a TTS engine providing `ui.TextToSpeech` (default `cool-tts`) and XAudio sinks (`XAudioSink`/`XAudioNode` tags); discovery failures leave the static fallback options in place.
- Cross-machine TTS: the machine hosting `cool-tts` must run `matchbox-service-lighter` at login (`.profile`) so the session server advertises the service; non-local services then appear labeled (e.g. `user-desktop:cool-tts`) and can be selected in the card.
- Tests: `tests/test_xhtml_live_migrate.js` targets app id `org.xintent.cool-ebook` and inspects card state through `window.coolEbooks.getDebugState()`.

## Dependencies
- Depends on: the matchbox card runtime (cool-xhtml-runtime, cool-http-bridge) and the injected `/matchbox202x.js` bridge; session-bus intents `fs.PickFile`, `ui.TextToSpeech` and XAudio/XBlob (per AGENTS.md, XBlobs must be natted at bridges and in the runtime for migrated XHtml cards, so audio can only be sent in the blob fields of messages); the `cool-tts` service (default TTS engine); external XAudio sinks (e.g. `flammenwerfer-phone`); CDN epubjs/jszip.
- Depended on by: the card runtime/launcher that reads `matchbox.toml` to register and serve the app; `tests/test_xhtml_live_migrate.js`.

## Notes
- App id is `org.xintent.cool-ebook` (singular "ebook") while the directory and display name are "ebooks" — consumers must match the manifest `id`.
- localStorage keys: `cool_ebooks_book_data` (base64 EPUB), `cool_ebooks_book_name`, `cool_ebooks_location` (start CFI), `cool_ebooks_page`; large EPUBs can hit the localStorage quota (caught and warned).
- The hard-coded `<option>`s in the two selectors are placeholders; `populateTagsOptions()` wipes and refills them from `/api/tags` at startup and restores prior selections best-effort.
- Pipeline depth is 3 concurrent TTS chunks; the per-session cookie `tts_session_<ts>` doubles as the XAudio `OutputId`/cookie for FIN stop signaling; `stopTts` also cancels local `speechSynthesis`.
- No book loaded? TTS still works via `DEFAULT_FALLBACK_BOOK_TEXT` in tts.js.
- Dark theme via CSS variables; `#viewer` is white since epub content is light.
