# route-intent.js

## Purpose
The HTTP→X11 intent dispatch module. It turns `POST /intent/:namespace/:action` requests into X11 intent frames (via `xintent`), supports long-lived streaming responses for channel-opening intents, serves the router's aggregate intent TOML manifest, and lets a device register/unregister itself as a peer over plain HTTP.

## Role in the architecture
Used by `index.js` (mounted at `POST /intent/:namespace/:action`; also supplies `aggregateTomlAsObject()` for `GET /api/tags` and `getActiveAudioStreams()` for `GET /api/debug/xaudio`). It is the bridge between HTTP clients (browsers/cards, Flammenwerfer, other bridges) and the X11 intent router, using `intent-helpers.js` for framing and `server-globals.js` for shared state.

## Key exports
Factory `module.exports = ({ X, root, clientWin, broadcastWsFrame }) => ({...})` returning `routeIntent`, `getAggregateToml`, `fetchAggregateToml`, `aggregateTomlAsObject`, `getActiveAudioStreams`.

## API
- `routeIntent(req, res)` — the main handler. Builds `intent = namespace.action`, validates/normalizes the payload, resolves `senderWin` (`X-Card-Window` header / `payload.cardWin` / default `clientWin`), then:
  - `bridge.Peer` (payload `app` + `manifest`): registers a device peer over HTTP — records the client IP in `server.lastKnownDeviceIps[app]`, creates or reuses a proxy X11 client window (`server.deviceProxyWindows[app]` / `server.proxyWindowToDevice[widHex]`), sets the `MATCHBOX_TOML` property to the device manifest, and returns `200 { status:'ok', intent, app, wid }`.
  - `bridge.Unpeer` (payload `app`): destroys the device's proxy window and removes the `deviceProxyWindows`/`proxyWindowToDevice` entries; returns `200 { status:'ok', intent, app }`.
  - Otherwise: closes streams for live-migrate intents (`sys.BeginLiveMigrate`, `sys.LiveMigrate`, `xhtml.LiveMigrate`, `sys.LiveMigrateCommit`, `xhtml.MigrateCard`, `sys.MigrateCard`), logs, wakes the target device, picks/advances a txId (`X-Tx-Id` header or `getNextTxId`), then:
    - If `opensChannel` (SYN/`Accept` present): `handleStreamedIntent(...)` — registers an HTTP channel session (`server.setChannelSession`) whose `messageFromX` writes multipart frames, resolves the attached data blob, dispatches to X11, and awaits the stream. For `xaudio.Play*` audio streams it dedupes by cookie: an existing primary stream gets `202 Accepted` and the frame is re-dispatched on the primary `txId`.
    - Else: one-shot dispatch, then `200 { status:'ok', intent, targetApp, txId }` with `Matchbox-Bridge`/`X-Tx-Id` headers.
- `getAggregateToml(req, res)` — serves the aggregate TOML manifest; returns JSON `{ intents: {} }` when absent, raw TOML when `?format=toml` or `Accept: text/x-toml|application/toml` (or on parse failure), else parsed JSON.
- `fetchAggregateToml()` — reads the `AGGREGATE_TOML` atom property from the router window (max 1,000,000 bytes) and returns the raw string (or null).
- `aggregateTomlAsObject()` — parsed aggregate TOML, or `{ intents: {} }`.
- `getActiveAudioStreams()` — list of `{ cookie, txId }` for in-flight HTTP audio streams.

## Dependencies
`@iarna/toml`, `../server-tools` (`Logger`), `../x11-promises/xintent`, `./server-globals` (`server`), `./intent-helpers` (`helpers`).

## Notes
- Module-level state: `activeHttpAudioStreams` (Map, keyed by cookie/OutputId), plus injected `clientWin`, `X`, `root`, `broadcastWsFrame`.
- `bridge.Peer`/`bridge.Unpeer` short-circuit before live-migrate cleanup, target-wake, and txId allocation; they touch the same `deviceProxyWindows`/`proxyWindowToDevice`/`lastKnownDeviceIps` state `ws-server.js` uses, so a device can peer over plain HTTP as well as WebSocket.
- `resolveDataBlob` translates card blob ids (`server.translateCardBlobToLocal`), or auto-creates an XBlob for inline objects.
- `wakeTargetDeviceIfNeeded` sends a UDP wake ping (port 12346) to the target device's last-known IP (from `server.lastKnownDeviceIps`), skipping localhost.
- `ensureAggregateTomlAtom` interns the `AGGREGATE_TOML` atom on demand.
- Internal: `ensureAggregateTomlAtom`, `fetchAggregateToml`, `wantsRawToml`, `resolveDataBlob`, `wakeTargetDeviceIfNeeded`, `registerHttpStreamChannel`, `handleStreamedIntent`.
