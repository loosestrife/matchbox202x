# cool-ebooks/js/tags.js

## Purpose
Populates the TTS-target and audio-sink `<select>` elements in the cool-ebooks card from live service discovery, so the card only offers TTS engines and XAudio sinks that are actually advertised on the session bus.

## Role in the architecture
Implements the discovery half of the distributed-desktop model (README §1.2): instead of hard-coding which machine runs cool-tts or which XAudioNode exists, the card queries `GET /api/tags` (served by the cool-http-bridge / card runtime) and fills the dropdowns. This is what lets the same card run on user-phone or user-laptop and still target the right TTS engine (e.g. `cool-tts` on the laptop vs. `flammenwerfer-phone` Android speech) and the right audio sink (`SESSION_SPEAKERS`, a desktop speaker, or the phone speaker).

## Key exports / API
Browser global (no module exports):
- `populateTagsOptions()` — async. Fetches `/api/tags` (JSON). Then:
  - TTS options: reads `tags.intents['ui.TextToSpeech']` (array of app ids; defaults to `['cool-tts']`). Rebuilds `#tts-app-select` with one `<option>` per provider, labeling `cool-tts` as "(Desktop Engine)" and `flammenwerfer-phone` as "(Android Speech)"; restores the previously selected value if still present.
  - Audio-sink options: reads `Object.keys(tags.XAudioSink || tags.XAudioNode)`. Rebuilds `#xaudio-node-select` with a leading `default` → "Default (SESSION_SPEAKERS)" option plus one per sink, labeling sinks containing `phone` as "(Phone Speaker)" and others "(Desktop Speaker)"; restores current selection or falls back to `default`.
- Failure mode: on fetch/parse error it logs a warning (`Could not fetch /api/tags for dynamic selector population`) and leaves the HTML's static options in place.

## Dependencies
- Imports: none; reads `#tts-app-select` and `#xaudio-node-select` from `cool-ebooks/index.html`; network: `GET /api/tags` (provided by the card runtime / cool-http-bridge).
- Used by: `js/app.js` calls `populateTagsOptions()` during `initApp()` (guarded by `typeof ... === 'function'`).

## Notes
- The static `<option>`s in `index.html` are only fallbacks; this function replaces them whenever `/api/tags` succeeds.
- Sink discovery keys off `XAudioSink` first, then `XAudioNode` — matching the XAUDIO "add speakers to your session" concept where sinks/nodes are advertised tags.
- Selection restoration is best-effort: only reapplies a value if it still exists among the newly discovered options.
