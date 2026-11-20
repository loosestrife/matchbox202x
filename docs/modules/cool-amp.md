# cool-amp — Winamp-style audio player & MediaStream broadcaster card

## Overview
`cool-amp` ("Cool Amp") is a self-contained XHTML card that plays an MP3 locally via the Web Audio API while simultaneously broadcasting simulated MediaStream audio frames as XBlobs over the XAudio channel. It is a pure client card — no server component — in the matchbox202x monorepo, discovered and opened like any other app through the XINTENT bus.

## Key files
- `cool-amp/index.html` — the card: inline CSS/JS Winamp-style player UI (64-bin visualizer, volume, file drop) that plays audio locally via Web Audio and sends `xaudio.XAudioPlay` intents
- `cool-amp/matchbox.toml` — TPS manifest declaring app `cool-amp` v0.1.0, the `index` HTML card, and the `fs.Open` intent (`invocation = "html"`) that opens it
- `cool-amp/music.mp3` — default demo track, fetched by the card from `/apps/cool-amp/music.mp3`
- `cool-amp/music.wav` — additional audio asset (not fetched by the card's code, which only loads `music.mp3`)

## Architecture / how it works
`cool-http-bridge` serves the card statically under `/apps/cool-amp/`, and the same bridge's `package-registry.js` scans `cool-amp/matchbox.toml`, publishing it as the `MATCHBOX_TOML` X11 window property for `xbus-daemon`/XINTENT discovery so the card shows up in `xintent.getTags()` and the Web Card Launcher. The card loads `/matchbox202x.js` (a bridge asset) to get `window.xintent`, `window.xblob`, and `window.xaudio`, then fetches `/apps/cool-amp/music.mp3` and decodes it with `AudioContext.decodeAudioData`. Playback graph is `BufferSource → Analyser (fftSize 64) → Gain → destination`, with the analyser driving the visualizer canvas. Every 500 ms it registers a synthetic audio chunk as an XBlob (`window.xblob.XBlobCreate`, type `audio/mp3`, base64) and sends `window.xaudio.XAudioPlay({ OutputId, cookie, streamId: 1, seqnum, sample: blobId, blob: blobId, controlWord: SYN, transferBlob: true })`; pause/stop go through `window.xaudio.controlStream`. The `fs.Open` intent with `invocation = "html"` just opens the card — the XAudio intents are sent at runtime and are not declared in the manifest.

## Run / build / test
No build step; serve the repo through the HTTP bridge (`bun cool-service-lighter` per README; the bridge serves the card at `/apps/cool-amp/`, default port 12345). It has no ports or env vars of its own. It can be opened via `fs.Open` intent, the Web Card Launcher, or `xhtml.LoadCard` (used by `tests/test_xhtml_live_migrate.js`).

## Dependencies
- Depends on: `cool-http-bridge` (static serving + `package-registry.js` discovery + the `/matchbox202x.js` runtime asset providing `window.xintent`/`xblob`/`xaudio`); XAudio channel for playback intents
- Depended on by: `cool-http-bridge` app registry (asserted in `cool-http-bridge/test/services.test.js`, `apps['cool-amp'].name === 'Cool Amp'`); `tests/test_xhtml_live_migrate.js` (discovery + load of `cool-amp/index`); XINTENT registry / desktop panel / Web Card Launcher at runtime

## Notes
- Broadcast chunks are synthetic: `sendMediaStreamChunk` base64-encodes the literal string `AUDIO_FRAME_SEQ_<n>_DATA_BYTES`, not real audio — only the local Web Audio playback is real.
- The log line "Generating local synth fallback." is misleading: no synth fallback exists; if the mp3 fetch fails, `audioBuffer` stays null and PLAY shows an alert.
- Stream id is `cool_amp_<epoch-ms>`, regenerated per play; `seqnum` resets each session; the 500 ms broadcast interval also drives the time display.
- No `[computer]` section in the manifest, so it is discovered as a local app without a host qualifier.
