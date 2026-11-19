# xbus-daemon/xintent-router.js

## Purpose
The XINTENT intent router — the largest and most central module in xbus-daemon. It takes `XINTENT_INTENT_V0` / `XINTENT_EVENT_V0` frames, resolves or creates XChannels, applies routing policy, dispatches to service windows, and implements the full XHTML live-migration protocol (cork → commit → flush, including channel redirection and XBlob NAT).

## Role in the architecture
The brain of the busmaster's control plane. It is the integration point among the channel registry (`./xchannel`), the blob store (`./xblob`), the service registry (`./xintent-registry`), the policy engine (`./xintent-policy` → `../cool-intent-router`), and cleanup (`./xintent-cleanup`). `server.js` dispatches `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0`/`XHTML_*` to this module and calls `xintentUnregisterWindow` on destroy.

## Key exports / API
- `handleXIntentIntentV0`, `handleXIntentEventV0`, `handleForwardingOfXChannelJsonFrame` — handler objects; all funnel into `tryToForwardTheFrame`.
- `handleXHtmlCorkWindowV0` / `handleXHtmlMigrateWindowV0` — explicit cork and atomic migrate (blobs + channels + queues + uncork/flush).
- `getAllMatchboxToml`, `parseWindowToml`, `parseWindowLighterToml` — re-exported from the registry for `server.js`'s window lifecycle.
- `xintentUnregisterWindow(destroyedWin)` — wraps `cleanupDestroyedWindow`.
- Internal: `tryToForwardTheFrame`, `forwardMessageToChannel`, `resolveOrCreateFrameChannel`, `dispatchMatchedIntent`, `executeLiveMigrateCommit`, `uncorkAndFlushWindowChannels`, `sendXIntentIntentV0`, `parseWindowId`, `parseFramePayloadAndIntent`, `checkToDrainIntentsQueue`, `waitForMigrationAck`/`resolveMigrationAck`, `selectChannelSendFn`.

## Key behaviors
- **Frame routing** (`tryToForwardTheFrame`): resolves existing channel → forward; else create/resolve a channel; special intents intercepted before policy:
  - `sys.ChannelRedirectResponse` / `sys.XBlobTransferredResponse` → resolve migration acks.
  - `sys.BeginLiveMigrate` → cork channels + blob events, respond `sys.BeginLiveMigrateResponse`, close channel.
  - `sys.LiveMigrateCommit` → `executeLiveMigrateCommit`.
  - `sys.TraceRoute` / `sys.AdjustChannel` → respond with hops / redirect a channel.
  - `xhtml.LiveMigrate` / `sys.LiveMigrate` → cork + record a `liveMigrateSessions` entry.
  - `sys.LiveMigrate` falls back to the `xhtml.LiveMigrate` registry if the `sys` registry is empty.
- **Channel forwarding** (`forwardMessageToChannel`): hairpin check (message must come from sender or handler end); corked windows queue the frame in `corkQueue`; `controlWord & 2` closes the channel unless it's a live-migrate keep-alive response.
- **Live-migrate commit** (`executeLiveMigrateCommit`): migrates channels (+`openChannels`), sends `sys.ChannelRedirected` to the other ends, sends `sys.ChannelRedirect` to `newCardWin` (+`remoteRuntimeWin`), migrates blobs (+`heldBlobs`), mints NAT aliases (`xblob.linkBlobAlias`) and writes `XBLOBWrite { aliasOf }`, sends `sys.XBlobTransferred` with `dataBlob` = the natted blob, rewrites queued senders, uncorks/flushes, then sends `sys.LiveMigrateCommitResponse` to the caller and `sys.LiveMigrateComplete` to the runtime(s), and closes the session channel.
- **`sendXIntentIntentV0`** (local, shadowing the x11-promises name): always materializes the payload into a `payloadBlob` (`xblobCreate` + `XBLOBWrite`), `implicitXBlobTransfer`s `payloadBlob`/`dataBlob` from `routerWin` to `targetWin`, and sends the `XINTENT_INTENT_V0` ClientMessage `[senderWin, channel, ctrlWord, payloadBlob, dataBlob]`.

## Dependencies
- Imports:
  - `server-tools` (`Logger`),
  - `x11-promises/xintent` (parse/send helpers, `atoms`, `widString`, `frameType`, `frameDesc`, `XClientMessage`, `XBlobWrite`),
  - `./index` (X connection + `routerWin`),
  - `./xblob`, `./xchannel`, `./xintent-registry`, `./xintent-policy`, `./xintent-cleanup`.
- Used by: `xbus-daemon/server.js` (dispatch table + lifecycle).

## Notes
- Migration acks are keyed `channel:<num>` / `blob:<id>` with an 800 ms timeout; timeouts resolve `{ timedOut: true }` rather than throwing.
- This is the NAT site for migrated XHTML cards: per the monorepo rule, XBlobs must be natted at bridges and in the runtime, so they travel only in the blob fields of messages — the router mints `nattedBlobId` aliases and carries the original `virtualBlobId` in the payload while the `dataBlob` field carries the new local ID.
- `sendXIntentIntentV0` is defined locally (not imported from x11-promises) because the busmaster always zero-copies payloads through the blob store.
- `intentsAwaitingServicesQueue` is drained by `checkToDrainIntentsQueue`, which the registry invokes when an intent first becomes available.
