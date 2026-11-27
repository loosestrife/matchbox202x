# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/net/XIntentTransport.kt

## Purpose
Transport layer of the Flammenwerfer client: an OkHttp WebSocket connection to the Matchbox bridge (`/xaudio?XAudioSink=<advertisedName>`, subprotocol `message-http`) plus an on-demand UDP wake-up listener.

## Role in the architecture
Implements the "Zero Active WebSockets when idle" model: the phone normally sits on a UDP wake-up port (default 12346) and opens the WebSocket only when the desktop pings it (or the user connects manually); once connected the socket is kept alive (the old 60-second idle disconnect is gone, so the WS survives behind Tailscale/NAT where UDP wake cannot reach the phone) and is automatically re-established with exponential backoff if it drops. On connect it sends `bridge.Advertise` (the phone's TOML capability manifest) and on disconnect `bridge.Deadvertise`, so the X session bus knows the Android enclave's membership ("membership is the connection").

## Key exports / API
- `object XIntentTransport`:
  - Enums: `WebSocketState` (DISCONNECTED / CONNECTING / CONNECTED / ERROR), `UdpState` (DISCONNECTED / LISTENING / ERROR).
  - `createTrustAllOkHttpClient()`: trust-all TLS + `hostnameVerifier { true }` (also sets `HttpsURLConnection` defaults), 10 s connect / infinite read timeout, 25 s ping interval; `okHttpClient` is a lazy singleton shared with the rest of the client (e.g. XBLOB downloads).
  - State + listener APIs: `webSocketState`, `udpState`, `add`/`removeWebSocketStateListener`, `add`/`removeUdpStateListener`, `updateWebSocketState`, `updateUdpState`.
  - `startUdpWakeListener(context, onDemandConnect)`: binds a `DatagramSocket` to the configured port, logs each ping, and calls `onDemandConnect` on the main thread when the WS is not already connecting.
  - `stopUdpWakeListener()`: closes the socket and cancels the job.
  - `resetWsIdleTimer(context, onDisconnect)`: legacy hook retained for callers — cancels any pending idle job and does nothing else; the socket is no longer torn down after 60 s of idle (it is kept alive while connected).
  - `sendBridgeAdvertise(context, webSocket)` / `sendBridgeDeadvertise(...)`: `bridge.Advertise` (with `app` + TOML `manifest` from `XIntentPreferences`) / `bridge.Deadvertise` events.
  - `connectWebSocket(context, onRawBytesReceived)`: no-op while CONNECTING/CONNECTED; stores the frame callback for reconnection; converts the bridge http(s) URL to ws(s) + `/xaudio?XAudioSink=<name>` (using the application context), adds the `Sec-WebSocket-Protocol: message-http` header, and routes all text/binary frames to the callback. On open it resets the reconnect attempt counter and sends `bridge.Advertise`.
  - Auto-reconnect: on an unexpected `onClosed`/`onFailure` (i.e. not a manual disconnect) it reschedules `connectWebSocket` with the stored callback after exponential backoff (2 s base, doubling per attempt, capped at 30 s).
  - `disconnectWebSocket(context?)`: marks the disconnect as manual (suppressing auto-reconnect), cancels any pending reconnect, sends `bridge.Deadvertise` if a context is given, and closes with 1000.

## Dependencies
- Imports: `XIntentPreferences` (bridge URL, advertised name, manifest, UDP port), `XIntentLogManager` (internal); OkHttp/Okio, `javax.net.ssl`, coroutines.
- Used by: `XIntentClient` (wraps `startUdpWakeListener` / `connectWebSocket`, passing the frame handler), `MainActivity` + `MainScreenSupport` (state enums/listeners, manual connect/disconnect), `XIntentDispatcher` (`resetWsIdleTimer`, `sendBridgeAdvertise`, `disconnectWebSocket`, reads `activeWebSocket`), `XIntentBlobClient` (shares the trust-all `okHttpClient` for XBLOB downloads).

## Notes
- TLS verification is fully disabled (trust-all certs, permissive hostname verifier) — acceptable for a LAN bridge, but the wire is not authenticated/encrypted against MITM.
- The WebSocket URL is derived by string-replacing the scheme prefix of the bridge URL.
- The WS is single: a second `connectWebSocket` while CONNECTING/CONNECTED is a no-op.
- The advertised app name is `<hostname>:flammenwerfer` (hostname from prefs, default `user-phone`).
