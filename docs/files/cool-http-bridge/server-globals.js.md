# server-globals.js

## Purpose
Module-level shared state for the bridge process: card-window records, blob/channel NAT tables, channel sessions, transaction-id counters, and a UDP wake-ping helper. Exported as a single mutable `serverGlobals` object.

## Role in the architecture
The cross-cutting state store used by `index.js`, `route-intent.js`, `route-xblob.js`, and `ws-server.js`. It lets HTTP and WebSocket paths agree on card window identity, translate card-local blob ids to local ids, track live channel sessions (per txId), and track/tear down active read streams.

## Key exports
`serverGlobals` (default export, a single object). Notable members:
- State tables: `channelNatTable` (txId→session), `cardChannelTable` (wid→{txId→session}), `cardWindows` (widHex→record), `lastKnownDeviceIps`, `deviceProxyWindows`, `proxyWindowToDevice`.
- Transaction ids: `globalTransactionIdCounter`, `getNextTxId()`, `advanceTxIdPast(minTxId)`.
- Id helpers: `parseWindowId(raw)` (hex/decimal→uint32, `0` if invalid), `normalizeBlobHex(raw)`.
- Card windows: `registerCardWindow(wid, appId, cardId, ws)`, `getCardNatInfo(cardWin)`, `registerCardStream(cardWin, readStream, res)`, `closeCardStreams(cardWin)`.
- Blob NAT: `setCardBlobNat(cardWin, virtualBlobId, localBlobId)`, `translateCardBlobToLocal(cardWin, blobId)`, `translateCardBlobToVirtual(cardWin, localBlobId)`.
- Channel NAT: `setCardChannelNat(cardWin, virtualTxId, localTxId)`, `setChannelSession(cardWin, txId, session)`, `getChannelSession(cardWin, txId)`, `deleteChannelSession(cardWin, txId)`.
- `sendUdpWakePing(targetHost, port=12346)`.

## API
- `registerCardWindow` — creates (or updates) a card record `{ wid, widHex, appId, cardId, ws, wsSet, blobNatTable, reverseBlobNatTable, channelNatTable, activeReadStreams, bufferedFrames, bufferedBlobEvents, createdAt, updatedAt }`; first-wins on appId/cardId defaults (`xhtml-card`/`main`), and adds `ws` to `wsSet`.
- `setCardBlobNat` — maps a virtual→local blob id for a card (with reverse table); returns the (possibly existing) mapping.
- `translateCardBlobToLocal` / `translateCardBlobToVirtual` — look up a blob id in the card's NAT table (returns the input unchanged when unmapped).
- `setChannelSession` / `getChannelSession` / `deleteChannelSession` — manage per-txId sessions in both `channelNatTable` and `cardChannelTable`; delete is scoped by cardWin.
- `registerCardStream` / `closeCardStreams` — track and tear down active blob read streams for a card (unpipe/destroy readStream, end response).
- `sendUdpWakePing` — fire-and-forget UDP `"ping"` to `host:port` (default 12346), logging success/failure.

## Dependencies
`dgram`, `../server-tools` (`Logger`).

## Notes
- All state is in-memory and process-scoped; nothing is persisted.
- `getNextTxId` is a simple auto-increment; `advanceTxIdPast` lets a client-provided txId push the counter forward (used by `route-intent.js`).
- `parseWindowId` coerces to unsigned 32-bit (`>>> 0`), matching X11 window id width.
