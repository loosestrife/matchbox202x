# cool-http-bridge — HTTP/WebSocket bridge exposing the X11 intent bus as an HTTP API

## Overview
cool-http-bridge is the matchbox202x service that turns the X11 session bus into a plain HTTP + WebSocket API. It boots an Express 5 + `ws` server, opens an X11 client, initializes `xintent`, creates the `http-intent-bridge` client window, and exposes XINTENT dispatch, XBlob I/O, and HTML-card session endpoints. It is the endpoint for browsers running HTML cards (via the `/matchbox202x.js` client lib), the Flammenwerfer Android client, and other bridges; as the far-side/generic bridge in bridge-to-bridge XBlob transfer it answers the near bridge's `POST /xblob/pull` direct-pull probe with `501`, forcing the hairpin-push fallback. Listens on `0.0.0.0:${PORT}` (default 12345).

## Key files
- `cool-http-bridge/index.js` — entry point: boots Express+ws, registers all routes, wires WebSocket server, listens on PORT
- `cool-http-bridge/conf.js` — config: `packagePath` dirs scanned for HTML-card app packages (user packages dir + repo root)
- `cool-http-bridge/intent-helpers.js` — HTTP-stream protocol helpers: multipart JSON/XBlob frame writing, payload validation, channel-control parsing, intent dispatch selection
- `cool-http-bridge/package-registry.js` — loads TOML card-app manifests (`matchbox.toml`) into an in-memory registry at import
- `cool-http-bridge/route-app.js` — serves static files for `/apps/:app/*path` from registered packages, blocking directory traversal
- `cool-http-bridge/route-intent.js` — `POST /intent/:namespace/:action` handler: one-shot + long-lived streaming intents, aggregate intent TOML, active-audio-stream debug; plus `bridge.Peer`/`bridge.Unpeer` to register/unregister a device peer over plain HTTP
- `cool-http-bridge/route-xaudio.js` — empty placeholder (0 bytes); XAudio currently flows through route-intent + ws-server
- `cool-http-bridge/route-xblob.js` — `/xblob/*` and `/blobs/*` handlers: create/write/read/transfer/grant/unlink/soft-link/broadcast/announce-host + the `/xblob/pull` direct-pull probe (always `501` → push fallback); downloads emit an RFC 5987 `Content-Disposition` (ASCII `filename` + `filename*=UTF-8''`)
- `cool-http-bridge/server-globals.js` — shared process state: card-window records, blob/channel NAT tables, channel sessions, txId counter, UDP wake ping
- `cool-http-bridge/ws-server.js` — WebSocket layer: upgrades `/ws`, `/remote-intents`, `/xaudio`; routes X11 channel + unchanneled intents to WS clients; registers remote devices/proxy windows; queues + UDP-wakes intents for offline devices
- `cool-http-bridge/assets/matchbox202x.js` — browser IIFE client lib (`window.xintent/xblob/xaudio/xhtml`), served at `/matchbox202x.js`, loaded by every card's `index.html`
- `cool-http-bridge/readme.md` — module notes: strict 1-XChannel = 1-WS-or-1-HTTP-stream rule
- `cool-http-bridge/test/services.test.js` — `node:test` suite for package registry, TOML parsing, and routeApp traversal blocking
- (`cool-http-bridge/assets/favicon.ico` — binary asset, served for apps)

## Architecture / how it works
1. `index.js` initializes `xintent` (via `../x11-promises`), opens the X11 client, creates the `http-intent-bridge` client window, then constructs `route-intent` (`{ X, root, clientWin, broadcastWsFrame }`) and `route-xblob` (`{ X, clientWin }`) factories and registers all routes on a fresh Express app.
2. `POST /intent/:namespace/:action` (`route-intent.js`) resolves the sender window (`X-Card-Window` header / `payload.cardWin` / default `clientWin`), picks/advances a txId (`X-Tx-Id` header or auto-increment), wakes the target device (UDP 12346 to last-known IP, skipping localhost), then dispatches via xintent (`sendXIntentIntentV0`, or `sendXAudioPlayV0`/`sendXAudioControlV0` for xaudio intents). `bridge.Peer`/`bridge.Unpeer` (payload `app`/`manifest`) short-circuit this path to create/destroy a device's proxy X11 window + `MATCHBOX_TOML` manifest over plain HTTP.
3. Channel-opening intents (`X-Channel-Control` SYN / `Accept`) open a long-lived `multipart/mixed` response; each X11 channel message is written as a JSON frame and/or XBlob frame (`intent-helpers.js` writes frames with boundary `MatchboxFrameBoundary_*`, `Matchbox-Bridge: 1.0` header); the stream finalizes on control-word FIN (`& 2`) or `disposition: 'final'`.
4. XBlob routes (`route-xblob.js`) translate raw HTTP bodies into X11 `XBlobCreate/Read/Transfer/Grant/Unlink/SoftLink/SoftUnlink/Broadcast/AnnounceHost` calls; downloads stream fd-backed blobs directly into the response (backpressure-tracked) or buffer them; card virtual blob IDs are translated to local IDs via `server-globals` blob NAT. `POST /xblob/pull` is the far-side half of the bridge-to-bridge transfer protocol (`polyfills.md`): it logs the requested `{ sourceHost, sourceBridgeUrl, sourceBlobId }` and always returns `501` `{ status: 'not_implemented' }` + `Matchbox-Bridge: 1.0`, so a near bridge (e.g. Flammenwerfer) transparently falls back to hairpin push (`GET <origin>/xblob/<id>` → `PUT /xblob`), which `routeXBlobCreate` logs via the `x-origin-host`/`x-origin-blob-id` provenance headers.
5. The WebSocket layer (`ws-server.js`) upgrades `/ws`, `/remote-intents`, `/xaudio` (subprotocol `message-http`), routes X11 channel events to the right WS clients, registers remote devices and their proxy X11 windows (`sys.Advertise` + `MATCHBOX_TOML`), and re-surfaces frames to card windows (channel/blob NAT + migration frames `sys.ChannelRedirect`/`sys.XBlobTransferred`). It also routes unchanneled (no txId) X11 intents/`XAUDIO_PLAY` frames to the matching device WS, holding them in a pending queue (30 s TTL) and UDP-waking the device when it is offline, then flushing the queue on re-advertise.
6. Card-session endpoints (`POST /api/card-session`, `/api/card-nat`, `ALL /api/card-snapshot/:cardWin`, `POST /api/card-hydrated`, `DELETE /api/card-session/:cardWin`) back HTML-card live migration; the snapshot endpoint waits up to 1200 ms for an `xhtml.RequestSnapshot` reply, falling back to a synthesized snapshot from `hydratedReport`.
7. `GET /api/tags` merges the router's aggregate intent TOML (`AGGREGATE_TOML` atom) with the served-app registry; `GET /apps/:app/*path` serves card files; `/matchbox202x.js` is served no-cache; `GET /api/debug/xaudio` lists active HTTP audio streams.

## Run / build / test
- Install deps at the repo root (`bun install` or `npm install`): `express`, `ws`, `@iarna/toml`, `serialize-error`, `dotenv`, `yargs`, `x11` (root `package.json`).
- Run: `node cool-http-bridge/index.js` (or `bun cool-http-bridge/index.js`). Prerequisite: a reachable X11 display (`$DISPLAY`/`XAUTHORITY`) — it opens an X11 client — and a matchbox202x X11 session with an intent router so intents can route; the Flammenwerfer Android client is the typical remote device.
- Env vars: `PORT` (HTTP listen port, default 12345), `HOME` (expands the `~` in the user package dir). Body parsers are set to a 2 GB limit for blob uploads.
- Test: `node --test cool-http-bridge/test/services.test.js` (or `node cool-http-bridge/test/services.test.js`). The registry tests require real packages present under `conf.packagePath` (`cool-amp`, `intent-test-card`); no X11 needed for the registry/traversal tests.

## Dependencies
- Depends on: monorepo modules `server-tools` (Logger, HttpError, loggerMiddleware) and `x11-promises` (`createClientWithPromises`, `xintent`); external libs `express`, `ws`, `@iarna/toml`, `serialize-error`, `dotenv`, `yargs`.
- Depended on by: HTML card apps that load `/matchbox202x.js` (e.g. `cool-amp`, `intent-test-card`, `cool-xhtml-runtime`, `cool-terminal`), the Flammenwerfer Android client (WS + HTTP intents), and top-level `tests/` (live-migrate, e2e-pipeline, Flammenwerfer DLNA suites).

## Notes
- Ports: HTTP on `0.0.0.0:12345` (override with `PORT`); UDP wake ping on 12346 (default; `sendUdpWakePing` / `pingInactiveSink`).
- CORS: `Access-Control-Allow-Origin: *` with allowed headers `Content-Type, X-Card-Window, X-Tx-Id, X-Channel-Control, X-Attached-Blob-Id, Prefer`; JSON responses pretty-printed (`json spaces: 2`).
- All NAT/channel state lives in-memory in `server-globals.js` (nothing persisted); package registry is first-registration-wins per app id/folder.
- `route-xaudio.js` is an empty placeholder; XAudio HTTP streaming flows through `route-intent.js` + `intent-helpers.js` + `ws-server.js`.
- Per the module readme: exactly 1 XChannel = 1 WebSocket connection (`/xaudio?XAudioSink=...`) OR 1 HTTP response stream (`/intent/...`), all tracked in `serverGlobals.channelNatTable`.
- Gotcha: a dropped WebSocket closes its open channels with a `{event: "http.502", ...}` FIN frame to the other side of the channel; proxy windows are preserved on idle disconnect (UDP wake) but destroyed on explicit deadvertise.
- Peer registration is not WebSocket-only: `POST /intent/bridge/Peer` (payload `app`+`manifest`) / `POST /intent/bridge/Unpeer` create/destroy a device's proxy X11 window + `MATCHBOX_TOML` manifest and update `lastKnownDeviceIps`/`deviceProxyWindows`/`proxyWindowToDevice` (shared with `ws-server.js`).
- Unchanneled (no txId) X11 intents aimed at an offline device are held in `pendingDeviceIntents` (30 s TTL, max 20 per device) and flushed on re-advertise; a UDP wake ping goes to the device's last-known IP in the meantime.
- XBlobs must be natted at the bridge and in the runtime (per AGENTS.md) — the browser NAT tables in `matchbox202x.js` mirror the server-side per-card records in `server-globals.js`.
- Bridge-to-bridge XBlob transfer (`polyfills.md`): this bridge plays the far/generic role — `POST /xblob/pull` always returns `501 { status: 'not_implemented' }` with `Matchbox-Bridge: 1.0`, so the near bridge falls back to hairpin push; inbound `PUT /xblob` carrying `x-origin-host`/`x-origin-blob-id` provenance headers is logged as bridged from origin `<host>:<blobId>`.
