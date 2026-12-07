# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/net/XIntentTransport.kt

## Purpose
Transport layer of the Flammenwerfer client: OkHttp WebSocket connections to the Matchbox bridges — one per configured bridge (`/xaudio?XAudioSink=<advertisedName>`, subprotocol `message-http`) — plus an on-demand UDP wake-up listener.

## Role in the architecture
Implements the "Zero Active WebSockets when idle" model: the phone normally sits on a UDP wake-up port (default 12346) and opens the WebSockets only when the desktop pings it (or the user connects manually) — one connection per active bridge, so the phone can ride several buses at once (e.g. `user-desktop` AND `user-laptop`). Each connected socket is kept alive (the old 60-second idle disconnect is gone, so the WS survives behind Tailscale/NAT where UDP wake cannot reach the phone) and is independently re-established with exponential backoff if it drops. On connect each bridge is sent `bridge.Advertise` (the phone's TOML capability manifest) and on disconnect `bridge.Deadvertise`, so each X session bus knows the Android enclave's membership ("membership is the connection"). This multi-bus presence is what lets the client act as a bridge-to-bridge NAT point for XBlobs (see polyfills.md, "XBlob Bridge-to-Bridge Transfer Protocols").

## Key exports / API
- `object XIntentTransport`:
  - Enums: `WebSocketState` (DISCONNECTED / CONNECTING / CONNECTED / ERROR), `UdpState` (DISCONNECTED / LISTENING / ERROR).
  - `createTrustAllOkHttpClient()`: trust-all TLS + `hostnameVerifier { true }` (also sets `HttpsURLConnection` defaults), 10 s connect / infinite read timeout, 25 s ping interval; `okHttpClient` is a lazy singleton shared with the rest of the client (e.g. XBLOB downloads).
  - Session model: one private `BridgeSession` per bridge id — holding the `WebSocket`, that bridge's `WebSocketState`, a manual-disconnect flag, and a reconnect attempt counter + job — stored in a `ConcurrentHashMap<String, BridgeSession>`, so the phone keeps multiple bridges connected at once.
  - State + listener APIs: `webSocketState` (now the aggregate of all sessions: CONNECTED if any is CONNECTED, else CONNECTING if any is CONNECTING, else ERROR if any is ERROR, else DISCONNECTED), `udpState`, `add`/`removeWebSocketStateListener`, `add`/`removeUdpStateListener`, `updateUdpState`; per-bridge `getWebSocket(bridgeId)`, `getBridgeState(bridgeId)`, `getBridgeStatesSnapshot()`, `add`/`removeBridgeStatesListener`, `updateBridgeState(bridgeId, newState)`; `activeWebSocket` resolves to the first CONNECTED session's socket (or the first non-null one).
  - `startUdpWakeListener(context, onDemandConnect)`: binds a `DatagramSocket` to the configured port, logs each ping, and calls `onDemandConnect` on the main thread when any active bridge is not already CONNECTING/CONNECTED.
  - `stopUdpWakeListener()`: closes the socket and cancels the job.
  - `resetWsIdleTimer(context, onDisconnect)`: legacy no-op hook retained for callers (no idle job remains).
  - `sendBridgeAdvertise(context, webSocket, bridgeName = "")` / `sendBridgeDeadvertise(...)`: `bridge.Advertise` (with `app` + TOML `manifest` from `XIntentPreferences`) / `bridge.Deadvertise` events; `bridgeName` is only used in the log line.
  - `connectBridge(context, bridge, onRawBytesReceived)`: no-op while that bridge's session is CONNECTING/CONNECTED; stores the frame callback (typed `(BridgeConfig, WebSocket, ByteArray, Context) -> Unit`) for reconnection; converts the bridge's http(s) URL to ws(s) + `/xaudio?XAudioSink=<name>` (using the application context), adds the `Sec-WebSocket-Protocol: message-http` header, and routes all text/binary frames to the callback tagged with the source `BridgeConfig`. On open it resets that session's reconnect attempt counter and sends `bridge.Advertise`.
  - Auto-reconnect: per session — on an unexpected `onClosed`/`onFailure` (i.e. not a manual disconnect) it reschedules `connectBridge` for that bridge with the stored callback after exponential backoff (2 s base, doubling per attempt, capped at 30 s).
  - `disconnectBridge(context?, bridgeId)` / `removeBridgeSession(context?, bridgeId)`: per-bridge manual disconnect (suppressing auto-reconnect), sends `bridge.Deadvertise` if a context is given, and closes with 1000; `removeBridgeSession` additionally drops the session from the map.
  - `connectAllBridges(context, onRawBytesReceived)`: connects every bridge from `XIntentPreferences.getActiveBridges(...)`; `disconnectAllBridges(context?)` disconnects every live session.
  - `connectWebSocket(context, onRawBytesReceived)` / `disconnectWebSocket(context?)`: legacy wrappers that delegate to `connectAllBridges` / `disconnectAllBridges` (dropping the `BridgeConfig` from the callback) so old callers still connect to all active bridges.

## Dependencies
- Imports: `BridgeConfig` (per-bridge `id` / `name` / `normalizedUrl`), `XIntentPreferences` (advertised name, manifest, UDP port, `getActiveBridges`), `XIntentLogManager` (internal); OkHttp/Okio, `org.json.JSONObject`, `javax.net.ssl`, coroutines, `java.util.concurrent.ConcurrentHashMap`.
- Used by: `XIntentClient` (wraps `startUdpWakeListener` / `connectBridge` / `disconnectBridge` / `connectAllBridges` / `disconnectAllBridges`, passing the frame handler), `MainActivity` + `MainScreenSupport` (state enums/listeners — `webSocketState`, `udpState`, `getBridgeStatesSnapshot`, per-bridge `add`/`removeBridgeStatesListener` — and per-bridge manual connect/disconnect / `removeBridgeSession`), `XIntentDispatcher` (`resetWsIdleTimer`, `sendBridgeAdvertise`, `disconnectWebSocket`, per-bridge `getWebSocket` / `getBridgeState` / `disconnectBridge`), `XIntentBlobClient` (shares the trust-all `okHttpClient` for XBLOB downloads).

## Notes
- TLS verification is fully disabled (trust-all certs, permissive hostname verifier) — acceptable for a LAN bridge, but the wire is not authenticated/encrypted against MITM.
- The WebSocket URL is derived by string-replacing the scheme prefix of the bridge URL.
- The WS is now per-bridge: a second `connectBridge` for the same bridge id while that session is CONNECTING/CONNECTED is a no-op, but distinct bridges connect independently; `connectWebSocket` / `connectAllBridges` fan out to every active bridge.
- The advertised app name is `<hostname>:flammenwerfer` (hostname from prefs, default `user-phone`).
