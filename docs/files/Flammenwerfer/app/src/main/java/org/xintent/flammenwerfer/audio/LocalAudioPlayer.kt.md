# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/audio/LocalAudioPlayer.kt

## Purpose
Local XAudio sink for the phone speaker: prefetches and plays audio XBlobs (via `MediaPlayer`) in response to xaudio intents from web cards, and reports back `XAudioPlayResponseV0` frames to the card JS.

## Role in the architecture
Implements the `doLocalAudioCapture` routing policy: instead of streaming XAudio through the desktop, the phone downloads the audio XBlob directly from the bridge (`GET <bridge>/xblob/<hexId>`), unlinks it server-side after download, and plays it locally. Owned by `CardsActivity`; its `triggerLocal*` entry points are invoked from the JS bridge (`XIntentJSBridge`) and, for playback, from `XIntentDispatcher` via `CardsActivity.instance`.

## Key exports / API
- `data class LocalAudioChunk(seqnum, streamId, cookie, tempAudioFile, sizeBytes, keepAlive)`.
- `class LocalAudioPlayer(context, onDispatchJsResponse: (JSONObject) -> Unit)`:
  - `triggerLocalPrefetch(jsonPayload)`: parses `sample` / `blobId` / `blob` → blob ID; if not cached, downloads the xblob on a single-thread executor and writes a temp `flammen_prefetch_*.wav` to the cache.
  - `triggerLocalAudioPlay(jsonPayload)`: parses `cookie` / `seqnum` / `streamId` / sample; resolves a temp file (prefetch cache → inline base64 `data`/`blob` → xblob download); enqueues a `LocalAudioChunk`; starts playback if idle.
  - `triggerLocalAudioControl(jsonPayload)`: handles `stop` / `pause` commands.
  - `stop()` / `release()`: clears the queue and releases the `MediaPlayer`.
  - Internal: `downloadAndUnlinkXBlob` (GET `/xblob/<hex>`, 5s/10s timeouts, then `XIntentBlobClient.unlinkXBlob` in `finally`); `playNextLocalAudioChunk` (`MediaPlayer` with `PARTIAL_WAKE_LOCK`, `USAGE_MEDIA` / `CONTENT_TYPE_SPEECH`); `onChunkCompleted` (emits `XAudioPlayResponseV0` with `status: 200`, `cookie`/`OutputId`, `streamId`, `seqnum`, `controlWord` 2 if queue empty and `!keepAlive` else 1; deletes the temp file; plays next chunk).
  - `resolveKeepAliveFlag`: from a `Connection` header or `keepAlive` field.

## Dependencies
- Imports: `XIntentPreferences` (bridge URL), `XIntentLogManager`, `XIntentProtocolParser` (blob-id parse, audio-byte extraction), `XIntentBlobClient` (unlink) (internal); framework `MediaPlayer`, `PowerManager`, `Base64`.
- Used by: `CardsActivity` (owner; `triggerLocal*` methods); indirectly via the activity from `XIntentJSBridge` and `XIntentDispatcher`.

## Notes
- XBlob lifecycle: blobs are unlinked from the server on every download (including the prefetch path) — playback is one-shot per blob ID.
- The `keepAlive` flag on the last chunk controls `controlWord` (1 = more to come vs 2 = final), which drives the card page's stream state.
- Playback uses the media-playback wake lock; the app declares the `WAKE_LOCK` permission in the manifest.
- Audio is written to `cacheDir` temp files with a `.wav` suffix regardless of the actual container (WAV trimming is done in the parser layer).
