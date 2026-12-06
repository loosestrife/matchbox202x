# cool-service-lighter/xaudio-node.js

## Purpose
The XAudio sink (speaker) implementation for cool-service-lighter. It resolves audio XBLOBs to files, plays them through an external player (`ffplay` by default), and manages per-output playback queues, stream control, and seek — answering `xaudio.*` intents with `XAudioPlayResponseV0` events.

## Role in the architecture
This is the "add speakers to your session" (XAUDIO) half of the lighter. It is the local consumer of audio that other services produce: the dispatcher (`intent-dispatcher.js`) routes `xaudio.Play/Prefetch/PlayStream/Control/Seek` frames (and the matching XAUDIO atoms) to it. It is the entity behind the `<hostname>-speakers` sink advertised in the lighter's `[XAudioSink]` manifest. It closes the loop from a TTS/media service's audio blob to actual sound on this machine, which is the README's `user-laptop:cool-tts` → speakers path.

## Key exports / API
- `init(g)` — sets module state `{X, lighterWin, sinkName, trackChild}`; `sinkName` overrides the default `${os.hostname()}-speakers`.
- `playSoundBlob(payload, senderWin, dataBlob, channel=0)` — enqueue for playback. Resolves `cookie` (OutputId/cookie, default sink), `blobId`, `streamId` (`payload.streamId ?? payload.stream`, default `1`), and `seqnum` (forced `null` when `streamId === 0`). Warns on unknown OutputId. For `streamId !== 0`, rejects stale `seqnum` with `XAudioPlayResponseV0 status:410 'Too Late'`. Otherwise enqueues in `playbackQueues` and runs `processQueue`.
- `prefetchSoundBlob(payload)` — `resolveBlobToFilePath` (cache to a temp file) without playing; returns `{status, filePath}`.
- `playStream(payload, senderWin)` — alias to `playSoundBlob`.
- `controlStream(payload, channel=0, controlWord=0)` — `stop`/`pause`/FIN → `stopProcess` (kill player(s) for a cookie/channel, or all).
- `seekStream(payload)` — logs and acknowledges `seekTo` (no real seek into the player).
- Internals: `getAudioPlayerCmd` (`AUDIO_PLAYER_CMD`→`XAUDIO_PLAYER_CMD`→`ffplay`), `createWavHeader` (synthesizes a 44-byte RIFF/WAV header), `resolveBlobToFilePath` (XBlobRead → fd-path or decoded buffer + WAV header → temp file, cached in `prefetchedBlobs`), `processQueue` (spawn player, on close `XBlobUnlink` + temp cleanup + send `XAudioPlayResponseV0` controlWord 1/2 + advance seq), `ensurePlaybackQueue`, `stopProcess`, `sendPlayResponseEvent` (uses `xintent.sendXAudioPlayResponseV0` falling back to `sendXIntentEventV0`; skips the send when `senderWin` or `channel` is missing).

## Dependencies
- Imports: `child_process` (`spawn`), `fs`, `path`, `os`, `../x11-promises/xintent` (`XBlobRead`, `XBlobUnlink`, `sendXAudioPlayResponseV0`/`sendXIntentEventV0`, `widString`, `routerWin`), `../server-tools` (`Logger`).
- Used by: `cool-service-lighter/index.js` (`xaudioNode.init`, and the dispatcher ctx). Listed in the `modules` sync manifest (line 74).

## Notes
- Player selection is env-driven: `AUDIO_PLAYER_CMD` or `XAUDIO_PLAYER_CMD`; if set, the file path is the only arg (`shell:true`); otherwise `ffplay -nodisp -autoexit [-volume N [-loop 0]] <file>`.
- `volume` is a 0..1 float mapped to ffplay's integer `-volume` (0..100); `loop` maps to `-loop 0`.
- Audio blobs are materialized to `os.tmpdir()/xaudio_<id>_<ts>.<wav|mp3>`; a raw PCM buffer without RIFF/ID3 magic gets a synthesized WAV header (defaults 22050 Hz, stereo, 16-bit). After playback the temp file and the bus blob (`XBlobUnlink`) are cleaned up.
- `trackChild` is a module-level no-op until `init` swaps in the real `process-supervisor.trackChild`, so player processes are killed on lighter shutdown.
- `seekStream` and per-item gaps (missing seqnum) are best-effort: it logs and skips, it does not fail the queue.
- `streamId` (payload `streamId`/`stream`, default `1`) rides on every `XAudioPlayResponseV0`; `streamId === 0` means "no sequence tracking": `seqnum` is ignored (forced `null`) and the 410 'Too Late' check is skipped for that stream.
