# x11-promises/xintent-frames.js

## Purpose
Wire-protocol layer for the XChannelFrame / XChannelJsonFrame family from `polyfills.md`: builds the 32-byte X ClientMessage buffer and provides send/parse helpers for `XINTENT_INTENT_V0`, `XINTENT_EVENT_V0`, the `XAUDIO_*_V0` atoms, and the XBLOB broadcast/destructor/stream-closed frames.

## Role in the architecture
Sits between `x11-promises.js` (raw promise-wrapped X calls) and `xintent.js` (public API). `xintent.js` injects the live context (interned atoms, logger, and the XBlob create/read/unlink/transfer/grant operations) via `setFrameContext`; this module keeps the frame encoding pure so it can be reused by routers and bridges. The control word (bit 0 SYN, bit 1 FIN) and the txId<16777216 / channel≥16777216 invariant from `polyfills.md` are enforced/logged here.

## Key exports / API
- Constants: `SYN = 1`, `FIN = 2`, `SYN_FIN = 3`; `widString(wid)` (`0x…` hex).
- `setFrameContext(ctx)` — merges `{ atoms, getLogger, XBlobCreate, XBlobTransfer, XBlobGrant, XBlobRead, XBlobUnlink }`.
- `buildClientMessageBuffer(targetWin, message_type, data)` → 32-byte Buffer (type 33 ClientMessage, format 32, target XID, atom, 5×uint32 LE).
- `XClientMessage(X, targetWin, message_type, data)` — dispatches the buffer via `X.SendEvent(..., NoEventMask)`.
- `sendXChannelJsonFrame(messageTypeAtom, X, routerWin, { targetWin, senderWin, txId, channel, controlWord, payload, payloadBlob, dataBlob, unlinkPayloadBlob=true })` — creates the payload blob if needed (`wrapPayloadIfNeeded` wraps `{intent|event|action}` payloads as `{xblobType:'Blob', type:'application/json', data}`), shares payload/data blobs with the target via `XBlobTransfer` (default) or `XBlobGrant`, validates txId/channel ranges, sends `[senderWin, channel, ctrlWord, payloadBlob, dataBlob]`, returns the payload blob id.
- Typed senders: `sendXIntentIntentV0`, `sendXIntentEventV0`, `sendXAudioPlayV0`, `sendXAudioPlayResponseV0`, `sendXAudioControlV0`.
- Parsers: `parseJsonFrame` / `parseXIntentIntentV0` (reads payload blob via `XBlobRead`, unlinks it by default, returns `{targetWin, senderWin, channel, controlWord, payload, payloadBlob, dataBlob, messageTypeAtom, headers}`), `parseXBlobBroadcastFrame`, `parseXBlobDestructorFrame`, `parseXBlobStreamClosedFrame` (recombines 32-bit size low/high).
- Logging/formatting: `getAtomName`, `frameType` (`ATOM:intent`), `formatControlWord` (`SYN,FIN`), `frameDesc` (`0x… - [ch:SYN]ATOM:intent -> 0x…`).

## Dependencies
- Imports: `./x11-promises` (for `x11.eventMask.NoEventMask`).
- Used by: `xintent.js` only (imports the full set and re-exports most of it).

## Notes
- `validateAndResolveChannel` only *logs* violations (txId ≥ 16777216, channel < 16777216, or both specified) — it does not throw; channel 0 / omitted means "no channel" (fire-and-forget).
- `shareFrameBlobs` is a no-op when `targetWin === senderWin` (loopback intents skip the grant/transfer).
- `parseJsonFrame` reads `payloadBlob` from `data[3]` falling back to `data[1]` (plain XJsonFrame vs XChannelJsonFrame).
- Module state is the mutable `frameCtx` object; calling `setFrameContext` twice (e.g. two `xintent.js` instances) merges into the shared context.
