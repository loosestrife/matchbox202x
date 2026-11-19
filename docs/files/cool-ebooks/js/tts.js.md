# cool-ebooks/js/tts.js

## Purpose
The "double-buffered" TTS pipeline and XAudio stream manager for the cool-ebooks card. It takes the visible page text, chunks it into word-sized pieces, dispatches each chunk to a TTS engine via the `ui.TextToSpeech` XIntent, receives the resulting WAV (as an XBlob or inline base64), and streams it to an XAudio sink with per-chunk playback confirmation — overlapping TTS synthesis and audio playback so reading is continuous.

## Role in the architecture
The consumer-side glue that proves the distributed TTS path in the README (user-laptop card → cool-tts on the desktop → XAudio to a sink, possibly the phone). It talks to `window.xintent` (bridge from `/matchbox202x.js`) for intents and `window.xaudio` for `XAudioPlay`/`controlStream`. It is the module that actually sends `ui.TextToSpeech` (target app chosen in `#tts-app-select`), creates/attaches XBlobs, and drives `XAudioPlay` to the chosen sink (`#xaudio-node-select`), honoring XChannel control words (SYN/FIN) and sequence numbers so out-of-order or dropped chunks are detected.

## Key exports / API
Browser globals (no module exports). Key state: `ttsQueue`, `ttsIndex`, `isTtsActive`, `currentTtsCookie` (`tts_session_<ts>`), `chunkPlaybackResolvers` (seqnum→resolve map), `receivedStreamFrames`, `sessionMasterStream`, `DEFAULT_FALLBACK_BOOK_TEXT`.
- Chunking/encoding: `chunkText(rawText, chunkSizeWords=25)` (sentence-aware), `bufferToBase64`, `base64ToBuffer`, `getSelectedElementValue(id, fallback)`.
- Frame/confirmation: `handleXAudioFrame(frameData, source)` — matches `XAudioPlayResponseV0`/`xaudio.PlaySoundBlobResponse`/`seqnum` frames to pending resolvers; `listenToSessionMasterStream(response, node)` — reads the HTTP multipart master stream, records frames, and routes them to `handleXAudioFrame`.
- TTS request: `requestTtsWithRetry(xintent, payload, app, seqnum)` (one retry after 600ms if still active), `dispatchTtsChunk(text, seqnum, cookie)` (builds `ui.TextToSpeech` payload with `Accept: 'audio/wav'`, `controlWord: xintent.SYN`, parses response, ensures an XBlob, streams to XAudio).
- Response parsing: `parseMultipartTtsResponse`, `extractBlobInfoFromPart` (reads `x-attached-blob-id`/`x-blob-id` headers or `json.data_blob`/`blobId`/`blob`, and inline `json.data` base64), `ensureXBlobForInlineAudio` (calls `xblob.XBlobCreate` for inline base64 audio).
- Playback: `streamBlobToXAudio(blobId, seqnum, cookie, node)` (calls `xaudio.XAudioPlay` with `streamId:1`, `seqnum`, `controlWord: SYN`, `transferBlob:true`, awaits the per-seqnum confirmation promise).
- Orchestration: `executePipelinedTtsQueue(queue, cookie, pipelineDepth=3)` (keeps up to 3 chunks in flight via `Promise.race`), `startDoubleBufferedTts(isAutoAdvance)` (chunks the page, runs the pipeline, then auto-advances to the next page), `resolvePageTextForTts(isAutoAdvance)` (uses `getVisiblePageText`, falls back to `DEFAULT_FALLBACK_BOOK_TEXT`, detects end-of-book by repeated page text), `sendControlStopSignal(cookie)` (`xaudio.controlStream` or `xaudio.ControlStream` intent with `FIN`), `stopTts(sendControlStop=true)`.

## Dependencies
- Imports: none; uses globals from `index.html` (`#tts-app-select`, `#xaudio-node-select`, `#chunk-size`, `#tts-play`), `js/debug.js` (`updatePipelineCounters`, `updateDebugMetrics`, `logDebug`, `formatBytes`, `updateTtsStatus`), `js/reader.js` (`getVisiblePageText`, `handlePageFlip`), and the injected `window.xintent`/`window.xaudio`/`xblob` bridges.
- Used by: `cool-ebooks/index.html` (script tag, 3rd of 5); its functions are called by `js/reader.js` (`startDoubleBufferedTts`, `stopTts`, `isTtsActive`) and `js/app.js` (`handleXAudioFrame` for WebSocket frames).

## Notes
- Pipeline depth is 3 concurrent chunks; the cookie (`tts_session_<Date.now()>`) is minted per playback session and used as both TTS context and the XAudio `OutputId`/`cookie` for stop signaling.
- `stopTts` cancels the local `speechSynthesis` too, clears resolvers/queue, and (if it was active and asked to) sends a FIN control stop so in-flight audio on the sink is dropped.
- `sessionMasterStream` is declared but the active stream handle is the per-`XAudioPlay` response (`playRes`); `sessionMasterStream` is reset to null in `stopTts`.
- End-of-book detection: if auto-advance sees the same page text twice in a row, it stops rather than looping.
