# index.js

## Purpose
Entry point of the `cool-http-bridge` service. Boots an Express 5 + WebSocket (ws) HTTP server that exposes X11-backed intent, XBlob, and card-session endpoints, and wires in the intent/xblob route modules plus the WebSocket server.

## Role in the architecture
Top-level orchestrator. Initializes `xintent` (via `../x11-promises`), opens the X11 client, creates the `http-intent-bridge` client window, then:
- Builds `route-intent` and `route-xblob` factories with shared X11/window handles.
- Registers all HTTP routes (see below) on a fresh `express()` app.
- Attaches the WebSocket server (`setupWebSocketServer`) and listens on `PORT` (default 12345) on `0.0.0.0`.

No module exports; it is the process entry point.

## Key exports
None (side-effecting entry script).

## API (registered routes)
Middleware:
- `serverTools.loggerMiddleware`
- XBlob upload-start logging on `/xblob`, `/blobs` (`isXBlobUploadRequest` / `logXBlobUploadStart`; detects Flammenwerfer via `x-forwarded-by`/`user-agent`).
- Body parsers at `2gb`: `express.raw` (all types), `express.json`, `express.text`; plus a fallback that JSON-parses buffer/string bodies.
- CORS: `Access-Control-Allow-Origin: *` and allowed headers `Content-Type, X-Card-Window, X-Tx-Id, X-Channel-Control, X-Attached-Blob-Id, Prefer`.

Routes:
- `POST /intent/:namespace/:action` → `routeIntent`
- XBlob: `POST|PUT /xblob`, `/xblob/XBlobCreate`, `/blobs`; `POST /xblob/XBlobRead|Transfer|Grant|Unlink|SoftLink|SoftUnlink|Broadcast`; `POST /xblob/pull` → `routeXBlobPull` (bridge-to-bridge direct-pull probe; this bridge always answers `501` so the near bridge falls back to streaming push); `PUT /xblob/:blobId`, `/blobs/:blobId`; `POST /xblob/XBlobWrite`, `/xblob/:blobId`, `/blobs/:blobId`; `GET /xblob/:blobId`, `/blobs/:blobId`; `DELETE /xblob/XBlobUnlink`, `/xblob`, `/xblob/:blobId`, `/blobs/:blobId`; broadcast `POST /blobs/:blobId/broadcast`, `/xblob/:blobId/broadcast`
- Card sessions: `POST /api/card-session`, `POST /api/card-nat`, `ALL /api/card-snapshot/:cardWin`, `POST /api/card-hydrated`, `DELETE /api/card-session/:cardWin`
- Static/asset: `GET /favicon.ico`, `/apps/favicon.ico`, `/matchbox202x.js` (no-cache), `GET /apps/:app`, `/apps/:app/*path` → `routeApp`
- `GET /api/tags` (merges `aggregateTomlAsObject()` + `getApps()`)
- `GET /api/debug/xaudio`
- Central error handler (4–arg) that logs and returns `serializeError`.

## Dependencies
`path`, `http`, `express`, `ws`, `serialize-error`, `../server-tools`, `../x11-promises/x11-promises` (`createClientWithPromises`), `../x11-promises/xintent`, `./server-globals`, `./ws-server` (`setupWebSocketServer`), `./route-app`, `./route-intent`, `./route-xblob`.

## Notes
- `route-intent` is constructed with `{ X, root, clientWin, broadcastWsFrame }`; `route-xblob` with `{ X, clientWin }`.
- `broadcastWsFrame` fans a frame out to the `wsClients` set maintained by the WebSocket server.
- `app.set('json spaces', 2)` pretty-prints JSON responses.
- Card snapshot endpoint waits up to 1200ms for a WS `xhtml.RequestSnapshot` reply, falling back to a synthesized snapshot from `hydratedReport`.
- `POST /xblob/pull` (registered in `registerRoutes` per the bridge-to-bridge transfer protocol in `polyfills.md`) is answered by `routeXBlobPull` with `501 { status: 'not_implemented' }` + `Matchbox-Bridge: 1.0`, advertising that direct pull is not enabled on this bridge; the near bridge (e.g. Flammenwerfer) then transparently falls back to hairpin push `GET <origin>/xblob/<id>` → `PUT /xblob`.
