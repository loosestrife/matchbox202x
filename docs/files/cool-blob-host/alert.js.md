# cool-blob-host/alert.js

## Purpose
Emits a fire-and-forget `ui.Alert` intent when `cool-blob-host` has to fall back to the slow X11 property transport because the SSH ControlMaster fast path is unavailable.

## Role in the architecture
It is the user-facing signal for the slow path. When a peer hop cannot be accelerated by an SSH ControlMaster `-L`/`-R` forward, `cool-blob-host` transfers blob bytes across the X server event loop (a violation of the "Single Control, Multiple Data" principle). This module broadcasts a `ui.Alert` intent to the router (`xbus-daemon`) so a notification consumer (e.g. `cool-notifications` via `zenity`) can tell the user that the fast path is disabled and how to enable it (`ControlMaster auto` + `ControlPath ~/.ssh/cm-%r@%h:%p` in `~/.ssh/config`).

## Key exports / public API
- `emitControlMasterFallbackAlert(X, routerWin, blobHostWin, remoteHostName)` — builds and sends the alert. Returns a boolean (`true` if sent, `false` if deduped/failed/skipped).
- `resetAlertedHost(hostName)` — removes a host from the dedup set so its next fallback re-alerts.

## Behavior
- Deduplicates per host via the module-level `alertedHosts` `Set`: the first fallback for a given `remoteHostName` alerts, later ones for the same host are suppressed.
- Payload: `intent: 'ui.Alert'`, `severity: 'warning'`, `title: 'XBlob Slow Path Active'`, `host: <key>`, and a `message` naming the host and the `~/.ssh/config` fix.
- Sent with `xintent.sendXIntentIntentV0(X, routerWin, { senderWin: blobHostWin, txId: 0, controlWord: xintent.SYN_FIN, payload })`; failures are logged (`logger.warn`) and returned as `false`, never thrown.

## Dependencies
- Imports: `../x11-promises/xintent` (`sendXIntentIntentV0`, `SYN_FIN`), `./xblob-globals` (`logger`).
- Used by: `./index.js` (in `handleIncomingHostConnect`, when the peer is behind an `ssh` process but no ControlMaster forward could be set up) and `./remote-fetch.js` (`fetchBlobFromRemoteHost`, when a hop must use the X11 property slow path).

## Notes
- `resetAlertedHost` is exported but has no callers in the current codebase — it is a public hook for re-arming the alert (e.g. after the user fixes `~/.ssh/config`).
- The alert is best-effort: a missing `X`/`routerWin`/`blobHostWin` short-circuits to `false` without logging.
