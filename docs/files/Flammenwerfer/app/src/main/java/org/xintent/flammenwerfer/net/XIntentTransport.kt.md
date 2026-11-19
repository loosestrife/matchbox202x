# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/net/XIntentTransport.kt

## Purpose
Transport layer of the Flammenwerfer client: an OkHttp WebSocket connection to the Matchbox bridge (`/xaudio?XAudioSink=<advertisedName>`, subprotocol `message-http`) plus an on-demand UDP wake-up listener.

## Role in the architecture
Implements the "Zero Active WebSockets when idle" model: the phone normally sits on a UDP wake-up port (default 12346) and opens the WebSocket only when the desktop pings it (or the user connects manually); a 60-second idle timer closes the socket again. On connect it sends `bridge.Advertise` (the phone's TOML capability manifest) and on disconnect `bridge.Deadvertise`, so the X session bus knows the Android enclave's membership ("membership is the connection").

## Key exports / API
- `object XIntentTransport`:
  - Enums: `WebSocketState` (DISCONNECTED / CONNECTING / CONNECTED / ERROR), `UdpState` (DISCONNECTED / LISTENING / ERROR).
  - `createTrustAllOkHttpClient()`: trust-all TLS + `hostnameVerifier { true }` (also sets `HttpsURLConnection` defaults); `okHttpClient` is a lazy singleton.
  - State + listener APIs: `webSocketState`, `udpState`, `add`/`removeWebSocketStateListener`, `add`/`removeUdpStateListener`, `updateWebSocketState`, `updateUdpState`.
  - `startUdpWakeListener(context, onDemandConnect)`: binds a `DatagramSocket` to the configured port, logs each ping, and calls `onDemandConnect` on the main thread when the WS is not already connecting.
  - `stopUdpWakeListener()`: closes the socket and cancels the job.
  - `resetWsIdleTimer(context, onDisconnect)`: 60s idle → disconnect.
  - `sendBridgeAdvertise(context, webSocket)` / `sendBridgeDeadvertise(...)`: `bridge.Advertise` (with `app` + TOML `manifest` from `XIntentPreferences`) / `bridge.Deadvertise` events.
  - `connectWebSocket(context, onRawBytesReceived)`: converts the bridge http(s) URL to ws(s) + `/xaudio?XAudioSink=<name>`, adds the `Sec-WebSocket-Protocol: message-http` header, and routes all text/binary frames to the callback.
  - `disconnectWebSocket(context?)`: sends `bridge.Deadvertise` if a context is given, closes with 1000.

## Dependencies
- Imports: `XIntentPreferences` (bridge URL, advertised name, manifest, UDP port), `XIntentLogManager` (internal); OkHttp/Okio, `javax.net.ssl`, coroutines.
- Used by: `XIntentClient` (wraps `startUdpWakeListener` / `connectWebSocket`, passing the frame handler), `MainActivity` + `MainScreenSupport` (state enums/listeners, manual connect/disconnect), `XIntentDispatcher` (`resetWsIdleTimer`, `disconnectWebSocket`).

## Notes
- TLS verification is fully disabled (trust-all certs, permissive hostname verifier) — acceptable for a LAN bridge, but the wire is not authenticated/encrypted against MITM.
- The WebSocket URL is derived by string-replacing the scheme prefix of the bridge URL.
- The WS is single: a second `connectWebSocket` while CONNECTING/CONNECTED is a no-op.
- The advertised app name is `<hostname>:flammenwerfer` (hostname from prefs, default `user-phone`).
