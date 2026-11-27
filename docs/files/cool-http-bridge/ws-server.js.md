# ws-server.js

## Purpose
The WebSocket layer of the bridge. It upgrades HTTP connections into WebSocket channels, routes X11 channel messages (and unchanneled intents) to the right WebSocket clients, registers remote devices (Flammenwerfer) and their proxy X11 windows, and forwards X11 blob/redirect events to card windows.

## Role in the architecture
Used by `index.js` (`setupWebSocketServer(server, { X, root, clientWin, logger, wsClients })`). It is the bidirectional counterpart to `route-intent.js`: intents can arrive over WebSocket, and X11 responses are pushed back to WS clients (and, via `resolveOrCreateXChannelSession`, re-surfaced to card windows). It depends on `server-globals.js` for shared state and on `xintent` for X11.

## Key exports
`formatMessageHttp`, `createWebSocketXChannel`, `setupWebSocketServer`.

## API
- `setupWebSocketServer(server, ctx)` — main entry. Installs the central X11 event dispatcher, creates a `ws.Server` (`noServer`, with subprotocol negotiation for `message-http`/`message/http`), wires `connection` (track client IP/sink, replay buffered frames/blob events, `message`/`close` handlers), and the `server.on('upgrade')` path. Returns the `wss` instance.
- `createWebSocketXChannel({ X, root, logger }, txId, ws, xaudioSink, msgPayload, controlWord)` — builds a channel session whose `messageFromX` reads the attached blob (when allowed), buffers frames on the card record (cap 50), fans the frame out to the owning WS plus all of the card's WS clients, and tears down the session on FIN (closing the WS only if it is a plain XAudio socket — never a proxy/appName connection).
- `formatMessageHttp(payload, blobData, txId, controlWord)` — renders a frame as either a single JSON part or a `multipart/mixed` (JSON part + XBlob part) matching the `message-http` subprotocol.
- Unchanneled intent dispatch: `dispatchUnchanneledIntentToWs(ctx, ev, parsed)` resolves the target sink from `payload.app`/`payload.XAudioSink`/`payload.sink`/`serverGlobals.proxyWindowToDevice[widHex]` (default `flammenwerfer-phone`); if a matching WS client is open it calls `deliverIntentFrameToWs`, otherwise it `queuePendingDeviceIntent`s the frame and `pingInactiveSink`s. `deliverIntentFrameToWs` either reuses/creates an XChannel session (channeled, `parsed.channel` set) or sends a single unchanneled WS frame (fetching the data blob when `shouldFetchChannelBlob` allows). `flushPendingDeviceIntents(ctx, ws, keys)` drains the queued frames for the given device keys into a just-registered device WS.
- Internal: `parseIncomingWsData` (multipart vs JSON), `shouldFetchChannelBlob`, `readChannelBlob`, `sendWsChannelFrame`, `handleSysAdvertise`/`handleSysDeadvertise` (proxy window + `MATCHBOX_TOML` manifest), `handlePlayResponse`, `handleWsIntent`, `resolveWsIntentTxId`, `handleSnapshotResponse`, `WS_EVENT_HANDLERS`, `dispatchWsMessage`, `closeWsChannels`/`handleWsClose`, `findMatchingWsClient`, `pingInactiveSink`, `resolveOrCreateXChannelSession`, `sendEventToCardRecordWs`, `forwardBlobEventToCardWs`, `handleCardMigrationControlFrame`, `setupX11EventDispatcher`, `handleWsUpgrade`, `ensureProxyWindow`, `destroyWsProxyWindow`, `extractManifestSink`, `pendingDeviceIntents` (module-level Map, deviceKey → queue, 30 s TTL, max 20 per device), `queuePendingDeviceIntent`, `deliverIntentFrameToWs`, `flushPendingDeviceIntents`, `dispatchUnchanneledIntentToWs`.

## Dependencies
`ws`, `../x11-promises/xintent`, `./server-globals`.

## Notes
- Upgrade paths: `/ws`, `/remote-intents`, `/xaudio` (others get 404). `?XAudioSink`/`?app` marks an XAudio socket; `?cardWin` registers a card window and attaches the WS; `?reattachTxIds` re-attaches migrated channels.
- `WS_EVENT_HANDLERS` maps events: `sys.Advertise`/`bridge.Advertise`→advertise, `sys.Deadvertise`/`bridge.Deadvertise`, `XAudioPlayResponseV0`/`XAudioControlResponseV0`/`ui.TextToSpeechResponse`/`ui.CopyResponse`/`fs.SaveAsResponse`/`fs.SendToResponse`/`sys.LiveMigrateResponse`/`xhtml.LiveMigrateResponse`/`xhtml.LoadCardResponse`→play-response, `xhtml.SnapshotResponse`→snapshot.
- `shouldFetchChannelBlob` skips the blob fetch for `sys.LiveMigrate`, `xhtml.LiveMigrate`, `sys.XBlobTransferred`, `ui.Copy`, `fs.SaveAs`, `fs.SendTo`; otherwise it fetches unless a `receive_data`/`fetch_blob`-style flag is explicitly false.
- `handleCardMigrationControlFrame` handles `sys.XBlobTransferred` (sets blob NAT + response), `sys.ChannelRedirect` (sets channel NAT + redirects session), and `sys.LiveMigrateComplete`.
- The X11 dispatcher (`setupX11EventDispatcher`) routes channeled frames through `resolveOrCreateXChannelSession` (which queues a pending intent + UDP-pings the sink when no card/device WS matches) and routes unchanneled `XINTENT_INTENT_V0`/`XAUDIO_PLAY_V0` frames to `dispatchUnchanneledIntentToWs`.
- `pendingDeviceIntents` holds unchanneled frames for offline devices (30 s TTL, max 20 per device); `flushPendingDeviceIntents` drains them when a device re-advertises (`sys.Advertise`).
- On WS disconnect, open channels for that socket are closed with an `http.502` FIN event; proxy windows are preserved on idle disconnect (UDP wake) but destroyed on explicit deadvertise.
- `pingInactiveSink` sends a UDP wake ping (port 12346) to an inactive target sink's last-known IP.
