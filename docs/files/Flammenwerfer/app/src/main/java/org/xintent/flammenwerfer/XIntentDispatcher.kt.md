# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDispatcher.kt

## Purpose
Core intent routing engine of Flammenwerfer. It (a) dispatches incoming XINTENT frames received over the session WebSocket to local Android handlers (audio playback, TTS, clipboard-adjacent card migration) and (b) provides the suspend functions used by the rest of the app to send outbound XINTENTs over HTTP (`/intent/<namespace>/<action>`).

## Role in the architecture
The phone hangs off the X session as a client of the session server (matchbox202x) and its HTTP intent surface (default port 12345 per `XIntentPreferences`). `XIntentClient.connectWebSocket` hands raw WS bytes to `handleWebSocketRawBytes`; this file decides which intents are serviced locally on the phone (XAudio sink, local TTS, live-migrate/load-card) and which are forwarded to the desktop via HTTP. XBLOB payloads are attached via `XIntentBlobClient.uploadXBlob` + the `X-Attached-Blob-Id` header, matching the monorepo rule that XBlobs travel in blob fields of messages (natted at bridges). Capability discovery responses (`/api/tags`) are interpreted here only for replacement-text extraction; catalog parsing lives in `XIntentCatalogParser`.

## Key exports / API
- `handleWebSocketRawBytes(webSocket, rawBytes, context)`: resets the WS idle timer, splits multipart frames (`XIntentProtocolParser.parseMultipartRawBytes`), dispatches each JSON frame.
- Incoming intent routing: `xaudio.PlaySoundBlob`/`XAudioPlay`/`xaudio.Play` → `CardsActivity.triggerLocalAudioPlay` → `XAudioPlayResponseV0`; `xaudio.ControlStream`/`XAudioControl` → `triggerLocalAudioControl` → `XAudioControlResponseV0`; `ui.TextToSpeech` → `triggerLocalTts` → `ui.TextToSpeechResponse`; `sys.LiveMigrate`/`xhtml.LiveMigrate`/`xhtml.LoadCard` → POSTs `{appId, cardId, runtimeHost}` to `<serverUrl>/api/card-session` to allocate a `cardWin`, replies with the matching `...Response` event (disposition=final, controlWord=2), then opens the card via `CardsActivity.instance.openIncomingMigratedCard(...)` or launches a fresh `CardsActivity` (extras `EXTRA_APP_NAME`, `EXTRA_CARD_NAME`, `EXTRA_CARD_WIN`, `EXTRA_HYDRATE_BLOB`); `sys.LiveMigrateComplete` → log only.
- Outbound suspend intents: `sendTextProcessIntent` (ui.TextProcess, default app cool-clips), `sendBridgePeerIntent`/`sendBridgeUnpeerIntent` (`/intent/bridge/Peer|Unpeer` with `peerHost`), `sendMediaTranscodeIntent` (media.Transcode → cool-transcoder, `Prefer: return=minimal`, streaming response), `sendFindDevicesIntent` (media.FindDevices), `sendMediaPlayIntent` (media.Play), `sendTextToSpeechIntent` (ui.TextToSpeech → cool-tts, returns audio bytes), `sendSendToIntent` (fs.SendTo), `sendPickFileIntent` (fs.PickFile, `holdOpenForWrite`), `sendXBlobBroadcast` (sys.BroadcastXBlob with hex `blobId`, `hostName`, `version`).
- Private HTTP helpers: `executeJsonPost`, `executeStreamingJsonPost` (line-based multipart reader keyed on `--MatchboxFrameBoundary` parts with per-part headers).

## Dependencies
- Imports: `config.XIntentPreferences`, `core.XIntentLogManager`, `net.XIntentTransport`, `protocol.XIntentProtocolParser`, `storage.XIntentBlobClient`; `okhttp3.WebSocket`, `org.json.JSONObject`, `kotlinx.coroutines`, `android.util.Base64/Log`, `HttpURLConnection`.
- Used by: `XIntentClient` (WS receive path), `XIntentDocumentsProvider` (fs.PickFile, sys.BroadcastXBlob), `XIntentJSBridge` (sendTextProcessIntent), `SendIntentController` (fs.SendTo, media.Transcode/Play, fs.PickFile), `PlayMediaController` (FindDevices/Play/Transcode), `MainScreenSupport` and `ProcessTextActivity` (text process, TTS, bridge peer), `XIntentTextToSpeechService` (sendTextToSpeechIntent).

## Notes
- All outbound intent posts carry `X-Forwarded-By: flammenwerfer` (web cards use `flammenwerfer-web-card`), so the session can attribute intent origin.
- `executeStreamingJsonPost` treats any JSON part named `ui.Progress` (with `percent`) as a progress event and `media.TranscodeResponseV0` / parts with a `url` or `X-Attached-Blob-Id` response header as the final response — both header cases are read case-insensitively.
- Local audio/TTS WS handlers are gated by `XIntentPreferences.isLocalAudioEnabled`/`isLocalTtsEnabled`; otherwise frames are silently dropped (no ack sent).
- `sendMediaTranscodeIntent`/`sendMediaPlayIntent`/`sendSendToIntent` upload the payload as an XBLOB first (streaming or base64-decoded) and pass the returned hex blob id as `X-Attached-Blob-Id`; inline `data`/`url` fields are only sent when no blob upload happened.
- `sys.LiveMigrate` replies sleep 120 ms before opening the card, and `handleWsLiveMigrateOrLoadCard` defaults `cardApp` to `cool-terminal` and `cardId` to `index`.
