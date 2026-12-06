# xbus-daemon/xchannel.js

## Purpose
The XChannel registry for xbus-daemon: allocates and tracks bidirectional channels between a sender window and a handler (service) window, and supports corking + migrating channels during XHTML live-migration.

## Role in the architecture
The channel-state core of the busmaster. A channel multiplexes one control stream into many data flows ("single control, multiple data"); client-side channels use the original 24-bit client `txId`, while server-minted channels live at/above the 24-bit boundary `16777216` (`0x01000000`). Used by the intent-router (routing/forwarding) and the XAudio handler (pinning play streams to a sink).

## Key exports / API
- State maps:
  - `activeChannels` — `channelNum -> channelObj`.
  - `txidToChannel` — `senderWin -> { [txId]: channelObj }` (client-side lookup).
  - `corkedWindows` (Set), `beginLiveMigrateWindows` (Set).
- `newChannel(senderWin, txId, xintentIntent)` — reuses an existing channel for the same `(senderWin, txId)`, else mints `channelNum >= CHANNEL_BASE` and stores the channel object `{ channelNum, senderWin, senderCookie (orig txId), handlerWin, intent, xintentIntent }`.
- `closeChannel(channelObj)` — removes from both maps.
- `getChannel(senderWin, channel)` — falsy/`0` channel → `null` (un-channeled frames are not looked up); `< CHANNEL_BASE` → client lookup, else server lookup.
- `getChannelToSend(targetWin, channelObj)` — what to send back: `{channel: 0}` for virtual, `{txId: senderCookie}` to the original sender, `{channel: channelNum}` to anyone else.
- `createVirtualChannel(senderWin, xintentIntent)` — transient channel 0 with `senderWin: null` for un-channeled routing frames.
- `getChannelForMessage(message)` — resolves the channel and logs unknown/unregistered senders.
- `listActiveChannels()`, `redirectChannel(channelNum, newHandlerWin)`.
- `isLiveMigrateChannel(channelObj)` — true if the intent is in `LIVE_MIGRATE_INTENTS` (e.g. `sys.LiveMigrate`, `sys.LiveMigrateCommit`, `sys.ChannelRedirect(ied)`, `sys.XBlobTransferred`, `sys.LiveMigrateComplete`, `xhtml.LiveMigrate/MigrateCard`, `sys.MigrateCard`, `sys.TraceRoute`, `sys.AdjustChannel`, `sys.BeginLiveMigrate`).
- `corkWindowChannels(cardWin)` — corks every non-live-migrate channel touching `cardWin` (marks `corkedForWin` + `corkQueue`).
- `migrateWindowChannels(oldWin, newWin)` — rebinds sender (re-keying `txidToChannel`, preserving `txId`) or handler for every non-live-migrate channel touching `oldWin`; returns the list of migrated channels.

## Dependencies
- Imports:
  - `server-tools` (`Logger`),
  - `x11-promises/xintent` (`atoms`, `widString`, `frameType`, `frameDesc`).
- Used by: `xbus-daemon/xintent-router.js` (routing, corking, migration) and `xbus-daemon/xaudio.js` (channel pinning for play streams).

## Notes
- Channel numbers wrap at `MAX_UINT32` back to `CHANNEL_BASE`.
- Live-migrate control channels are exempt from corking/migration (`isLiveMigrateChannel`) so the migration protocol itself can flow while the card is mid-move.
- `corkedForWin`/`corkQueue` are set on the channel object (not in a separate map); the router flushes them via `uncorkAndFlushWindowChannels`.
- `getChannel` now guards `!channel` and returns `null` for channel 0, so channel-less frames (e.g. un-channeled routing/audit frames) never touch the client/server channel maps; callers (`xintent-router`, `xaudio`) treat "no channel" as a normal state and only allocate on SYN frames that carry a channel number.
