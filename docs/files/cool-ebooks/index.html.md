# cool-ebooks/index.html

## Purpose
The HTML card UI for cool-ebooks: an EPUB reader with a "double-buffered" text-to-speech pipeline, page navigation, TTS target / audio sink selection, and an IPC debug panel. It is the main (and only) card registered by `cool-ebooks/matchbox.toml`.

## Role in the architecture
This is the XHTML card that the distributed platform renders wherever the user is (README example: card on user-phone while the EPUB lives on user-laptop). It is served by the card runtime (cool-xhtml-runtime / cool-http-bridge), which injects the XIntent bridge and exposes `/api/tags` discovery. All platform interaction is delegated to the modular JS files loaded at the bottom of the page (`js/debug.js`, `js/tags.js`, `js/tts.js`, `js/reader.js`, `js/app.js`), which use the injected `window.xintent` / `window.xaudio` bridges to send intents (`fs.PickFile`, `ui.TextToSpeech`, XAudio playback) to services like cool-tts and XAudio sinks across the session.

## Key exports / API
No JS exports (static HTML). Key UI elements (by id):
- File loading: `#file-input` (local `.epub` file picker), `#xintent-pick` (sends XIntent `fs.PickFile`).
- Navigation: `#prev`, `#next` (page flip), `#page-input` / `#page-total` / `#page-go` (jump to page).
- TTS controls: `#chunk-size` (15/25/40 words per TTS chunk, default 25), `#tts-play` (`startDoubleBufferedTts`), `#tts-stop` (`stopTts`).
- Target selection: `#tts-app-select` (TTS engine, default `cool-tts`, alt `flammenwerfer-phone`), `#xaudio-node-select` (audio sink: default `SESSION_SPEAKERS`, `user-desktop-speakers`, `flammenwerfer-phone`); both are repopulated dynamically by `js/tags.js` from `/api/tags`.
- Status/debug: `#tts-status` (pipeline status line), `#debug-pending-tts`, `#debug-buffered-play`, `#debug-words`, `#debug-bytes`, `#debug-rtt` (metrics), `#debug-log` (telemetry log).
- `#viewer` — the 550px-tall container where epub.js renders the book iframe.

Dependencies loaded: CDN `jszip@3.10.1` and `epubjs` (epub.min.js), plus the five local `js/*.js` files in load order.

## Dependencies
- Imports: CDN scripts (jszip, epubjs); local `js/debug.js`, `js/tags.js`, `js/tts.js`, `js/reader.js`, `js/app.js`; at runtime the injected `window.xintent` bridge (loaded by `js/app.js` from `/matchbox202x.js`, served by cool-http-bridge assets).
- Used by: `cool-ebooks/matchbox.toml` (`[[cards]] path = "index.html"`); app id `org.xintent.cool-ebook` appears in `tests/test_xhtml_live_migrate.js`.

## Notes
- Dark theme via CSS variables (`--bg: #1e1e2e`, accent `#ff79c6`/`#50fa7b`); `#viewer` is white since epub content is light.
- The hard-coded `<option>` values in the two selectors are placeholders — `populateTagsOptions()` wipes and refills them from `/api/tags` at startup, so the actually available TTS apps/sinks come from live service discovery.
- Page title: "Cool-Ebooks - EPUB & Double-Buffered TTS Reader".
