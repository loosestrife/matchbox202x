# xbus-daemon/xintent-cleanup.js

## Purpose
Cleanup logic for destroyed windows: removes a dead window from every registry, closes or resets its channels, cancels in-flight intents it was sending, and re-forwards intents whose handler died.

## Role in the architecture
Implements the "membership is the connection" design — when a window vanishes, its registrations, channels, and pending intents are reconciled automatically (no unregister protocol, no keepalives). Called by the router's `xintentUnregisterWindow`, which is wired into `DestroyNotify` handling in `server.js`.

## Key exports / API
- `cleanupDestroyedWindow(ctx)` — the entry point. `ctx` is dependency-injected (registries, queues, X send helpers).
  - Checks `windowHasRegistrations` (windowRegistry, intentRegistry, lighterRegistry, lighterAudioRegistry, awaiting-services queue, activeChannels) and logs.
  - Prunes `intentRegistry`, `lighterRegistry`, and `windowRegistry`; if anything changed, calls `updateAggregateToml()`.
  - Prunes the sender's pending frames from `intentsAwaitingServicesQueue` (only those with `payload.Accept`).
  - For each active channel, runs `cleanupChannelForDestroyedWindow`:
    - dead **sender** → send `sys.Cancel` (`disposition: 'cancel'`, `reason: 'connection reset by peer'`) to the handler and `closeChannel`.
    - dead **handler** → reset `handlerWin = null` and queue `channelObj.originalIntent` for retry.
  - Re-forwards any queued intents via `tryToForwardTheFrame`.
- Internal helpers: `windowHasRegistrations`, `pruneWindowFromRegistryMap`, `prunePendingQueueForSender`, `cleanupChannelForDestroyedWindow`.

## Dependencies
- Imports:
  - `server-tools` (`Logger`),
  - `x11-promises/xintent` (`widString`).
- Used by: `xbus-daemon/xintent-router.js` (`xintentUnregisterWindow` wraps this).

## Notes
- Everything is injected through `ctx` (including `sendXIntentIntentV0`, `getChannelToSend`, `closeChannel`, `tryToForwardTheFrame`), so this module stays decoupled from the router and the X connection.
- Only intents with `payload.Accept` are pruned from the awaiting-services queue — non-accept frames are left for other handling.
