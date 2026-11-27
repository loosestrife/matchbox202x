# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentClient.kt

## Purpose
Facade singleton (`object XIntentClient`) for the Flammenwerfer Android app. It is the public API surface that the rest of the app uses to talk to the matchbox202x session: connection management (UDP wake listener + WebSocket), device/hostname/manifest configuration accessors, log access, and thin re-exports of blob, protocol, and catalog helpers. It also defines the shared data models (`Result`, `AppCardModel`, `SendToTarget`, `MediaPlayTarget`) used across activities.

## Role in the architecture
Flammenwerfer is the Android bridge app that hangs the phone off the X session. This object sits between the UI layer (MainActivity, MainScreenSupport, cards) and the lower modules in the same package: `config.XIntentPreferences` (server URL, hostname, UDP port, manifest), `net.XIntentTransport` (UDP wake listener, OkHttp WebSocket), `core.XIntentLogManager` (log ring buffer), `protocol.XIntentProtocolParser` (multipart/blob parsing), `storage.XIntentBlobClient` (XBLOB unlink), and `XIntentCatalogParser` (capability tag parsing). It wires the WebSocket receive path into `XIntentDispatcher.handleWebSocketRawBytes`, so every raw WS frame the phone receives is handed to the dispatcher for XINTENT routing.

## Key exports / API
- `FLAMMENWERFER_MANIFEST`: TOML manifest the phone advertises — `[computer] host="user-phone"`, `[app] id="user-phone:flammenwerfer"`, `[intents]` (ui.Copy, ui.Paste, ui.TextToSpeech, fs.PickFile, fs.SendTo, xhtml.LoadCard, xhtml.LiveMigrate, sys.LiveMigrate), `[XAudioSink] name="user-phone:flammenwerfer"`.
- Constants re-exported from `XIntentPreferences`: `DEFAULT_SERVER_URL`, `DEFAULT_HOSTNAME`, `DEFAULT_UDP_PORT`, `DEFAULT_REMOTE_DEVICE`.
- Enums: `WebSocketState` (DISCONNECTED/CONNECTING/CONNECTED/ERROR), `UdpState` (DISCONNECTED/LISTENING/ERROR).
- Data classes: `Result` (success, statusCode, errorMessage, responseBody, rawBytes, replacementText, attachedBlobId), `AppCardModel`, `SendToTarget` (with `accept` mime filter and `supportsMediaPlay`), `MediaPlayTarget`.
- `startUdpWakeListener(context)` / `connectWebSocket(context)`: UDP datagram wake → open WebSocket to the session; WS bytes routed to the dispatcher.
- `getUdpPort`/`setUdpPort` (setting restarts the UDP listener), `getHostname`/`setHostname`, `getAdvertisedName`, `getManifest`.
- `getLogHistory()`/`addLog(entry)`: log manager pass-through.
- Re-exports: `unlinkXBlob`, `parseBlobId`, `formatBlobIdHex`, `trimWavBinaryBytes`, `extractAudioBytesFromRawResponse`, `parseSendToTargets`, `parseMediaPlayTargets`.

## Dependencies
- Imports: `org.xintent.flammenwerfer.config.XIntentPreferences`, `core.XIntentLogManager`, `net.XIntentTransport`, `protocol.XIntentProtocolParser`, `storage.XIntentBlobClient` (same module), plus `android.content.Context`.
- Used by: `MainActivity` (startUdpWakeListener, UDP port, app cards), `MainScreenSupport` (connectWebSocket, startUdpWakeListener), `SendIntentActivity`/`SendIntentController`/`PlayMediaActivity`/`PlayMediaController` (data models, targets), `XIntentCatalogParser` (models, `Result`), `ProcessTextActivity` and `XIntentTextToSpeechService` (`Result`); tests `XIntentClientTest` (unit), `ExampleInstrumentedTest`, `LiveMigrateEspressoWebTest` (androidTest).

## Notes
- `setUdpPort` has a side effect: it persists the port and immediately restarts the UDP wake listener.
- `FLAMMENWERFER_MANIFEST` hardcodes the default host `user-phone`; the runtime manifest (`XIntentPreferences.getManifest`) and the advertised name (`getAdvertisedName` = `<hostname>:flammenwerfer`) follow the configured hostname, matching the session's cross-host intent routing convention (`libplatform intent ... --app user-desktop:cool-tts`).
- `Result.rawBytes` carries binary payloads (picked files, TTS audio) — the dispatcher fills it from raw HTTP response bytes, not decoded text.
