# cool-amp/index.html

## Purpose
Self-contained HTML card (inline CSS + JS) implementing "Cool Amp", a Winamp-style audio player that plays an MP3 locally via the Web Audio API and simultaneously broadcasts simulated MediaStream audio frames as XBlob XBlobs over the XAudio channel.

## Role in the architecture
A "cool-*" XHTML card in the matchbox202x monorepo: it has no server component and is served statically by `cool-http-bridge` under `/apps/cool-amp/` (the default track is fetched from `/apps/cool-amp/music.mp3`). It talks to the bridge purely over HTTP/JS globals: the `window.xintent` client library (loaded from `/matchbox202x.js`, i.e. `cool-http-bridge/assets/matchbox202x.js`), `window.xblob` for XBLOB creation, and `window.xaudio` for XAudio playback packets. Its manifest (`cool-amp/matchbox.toml`) exposes it to the XINTENT bus via the `fs.Open` intent with `invocation = "html"`, so the desktop panel / launcher can open it like any other app.

## Key exports / API
- UI elements: `.amp-player` card; `#track-title` (scrolling track name), `#visualizer` (64-bin frequency bar canvas, `requestAnimationFrame` loop), `#time-display`, `#chunk-counter`, `#status-badge` (IDLE/PLAYING/PAUSED/STOPPED), PLAY/PAUSE/STOP buttons (`#btn-play`, `#btn-pause`, `#btn-stop`), `#vol-slider` + `#vol-text` (0–1, default 0.8), `#file-drop-zone`/`#file-input` (custom mp3/mpeg/wav load), `#stream-log`.
- JS entry points (inline `<script>`): `ensureXIntent()` (injects `/matchbox202x.js` if `window.xintent` missing), `loadDefaultTrack()` (fetches `/apps/cool-amp/music.mp3`), `loadAudioFile(arrayBuffer, name)` (AudioContext `decodeAudioData`), `startPlayback()` / `pausePlayback()` / `stopPlayback()`, `sendMediaStreamChunk(base64Chunk, seq)`, `drawVisualizer()`, `log(msg)`.
- Intents/protocol sent: `window.xaudio.XAudioPlay({ OutputId, cookie, streamId: 1, seqnum, sample: blobId, blob: blobId, controlWord: window.xintent.SYN, transferBlob: true })` every 500 ms; pause/stop via `window.xaudio.controlStream({ command: 'pause'|'stop', OutputId, cookie, streamId: 1 })`; each chunk is first registered with `window.xblob.XBlobCreate({ type: 'audio/mp3', data: base64, _dataType: 'base64', xblobType: 'Blob' })`.
- Web Audio graph: `BufferSource → Analyser (fftSize 64) → Gain → destination`.

## Dependencies
- Imports: none at build time; runtime loads `/matchbox202x.js` (cool-http-bridge asset, provides `window.xintent`/`window.xblob`/`window.xaudio`) and fetches `/apps/cool-amp/music.mp3` from `cool-amp/music.mp3` in this directory.
- Used by: `cool-amp/matchbox.toml` (`[[cards]] id = "index"`); registered app asserted in `cool-http-bridge/test/services.test.js` (`apps['cool-amp'].name === 'Cool Amp'`); loaded end-to-end via `xhtml.LoadCard` in `tests/test_xhtml_live_migrate.js` (discovery + load of `cool-amp/index`).

## Notes
- The broadcast chunks are synthetic: `sendMediaStreamChunk` base64-encodes the literal string `AUDIO_FRAME_SEQ_<n>_DATA_BYTES`, not real audio frames — only local Web Audio playback is real. The 500 ms interval also drives the time display.
- Log line "Generating local synth fallback." is misleading: no synth fallback exists; if the mp3 fetch fails, `audioBuffer` stays null and PLAY shows an alert.
- Runs on whatever port the HTTP bridge serves (default 12345); no ports/env vars of its own. Stream id is `cool_amp_<epoch-ms>` regenerated per play; `seqnum` resets each session.
