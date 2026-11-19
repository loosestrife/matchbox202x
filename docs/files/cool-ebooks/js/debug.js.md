# cool-ebooks/js/debug.js

## Purpose
Debug telemetry layer for the cool-ebooks card: maintains pipeline counters, renders metrics into the debug panel, provides the log/status helpers used by every other module, and exposes a global `window.coolEbooks` inspection object for interactive debugging.

## Role in the architecture
First module loaded by `index.html`, so its functions (`logDebug`, `updateTtsStatus`, `updatePipelineCounters`, `updateDebugMetrics`, `formatBytes`) exist as globals before `tts.js`/`reader.js` call them. It turns the TTS/XAudio IPC pipeline (XIntent `ui.TextToSpeech` → XBlob → XAudio stream) into visible telemetry: pending-TTS count, in-playback buffer count, words sent, WAV bytes received, and last RTT — the metrics described by the README's "Inspectable" philosophy, at card level.

## Key exports / API
Browser globals (no module exports):
- Counters (module-level): `totalWordsSent`, `totalBytesReceived`, `pendingTtsCount`, `bufferedPlayCount`.
- `updatePipelineCounters(pendingDelta, bufferedDelta)` — adjusts the two pipeline counters (clamped at 0) and writes them to `#debug-pending-tts` / `#debug-buffered-play`.
- `formatBytes(bytes)` — human-readable size (B/KB/MB/GB).
- `logDebug(msg)` — appends a timestamped line to `#debug-log` and scrolls to bottom.
- `updateDebugMetrics(words, bytes, rttMs)` — accumulates totals and updates `#debug-words`, `#debug-bytes`, `#debug-rtt`.
- `updateTtsStatus(msg)` — sets the `#tts-status` text.
- `window.coolEbooks` — inspection object with getters: `getReceivedStreamFrames()`, `getPendingResolvers()`, `getTtsQueue()`, `getTtsIndex()`, `getMasterStreamBytesReceived()`, and `getDebugState()` (full snapshot: `isTtsActive`, `currentTtsCookie`, counters, `masterStreamBytesReceived`, `masterStreamChunksCount`, `receivedFramesCount`, pending resolvers, queue length, `receivedStreamFrames`).

## Dependencies
- Imports: none; reads DOM ids defined in `cool-ebooks/index.html` (`debug-log`, `debug-pending-tts`, `debug-buffered-play`, `debug-words`, `debug-bytes`, `debug-rtt`, `tts-status`).
- Reads globals owned by `js/tts.js` (defensively, with `typeof` guards): `receivedStreamFrames`, `chunkPlaybackResolvers`, `ttsQueue`, `ttsIndex`, `sessionMasterStream`, `isTtsActive`, `currentTtsCookie`.
- Used by: all other cool-ebooks JS modules call its helpers; listed in `modules` (line 115).

## Notes
- Every DOM access is null-guarded (`if (el)`), so the file is safe to load without the card DOM.
- `getDebugState()` is the intended live-migration/E2E debugging surface (used by tests that inspect card state), alongside console logs.
