# xbus-daemon/server.js

## Purpose
The busmaster event loop. Interns all protocol atoms, creates/advertises the router window, claims X11 selection ownership, and dispatches incoming `ClientMessage` events to the XINTENT/XBlob/XAudio handlers, with per-client serialized task queues and XSecure policy enforcement.

## Role in the architecture
This is the heart of xbus-daemon: it turns raw X11 `ClientMessage` traffic into the platform's IPC protocols. It wires the handler modules (`./xintent-router`, `./xblob`, `./xaudio`) to the XSecure policy engine (`../cool-intent-router`) and to window lifecycle (TOML discovery, cleanup on destroy). It is the only place that owns the router window and the `XINTENT`/`XCHANNEL` selections.

## Key exports / API
- `buildDispatchAtomsMap()` / `internAndBuildDispatchTable()` — atom name → handler map, then atom ID → handler dispatch table.
  - `XINTENT_INTENT_V0` → `router.handleXIntentIntentV0`
  - `XINTENT_EVENT_V0`, `XAUDIO_PLAY_RESPONSE_V0` → `router.handleForwardingOfXChannelJsonFrame`
  - `XBLOB_CREATE/GRANT/UNLINK/TRANSFER/BROADCAST/STREAM_CLOSED/SOFT_LINK/SOFT_UNLINK/ANNOUNCE_HOST/DROP_HOST/HOST_CONNECT_V0` → `xblob.*`
  - `XAUDIO_GET_AUDIO_OUTPUTS/PLAY/CONTROL_V0` → `xaudio.*`
  - `XHTML_CORK_WINDOW_V0`, `XHTML_MIGRATE_WINDOW_V0` → `router.*`
  - `NON_DISPATCH_ATOMS` — atoms interned but not routed (e.g. `MATCHBOX_TOML`, `AGGREGATE_TOML`, `SERVICE_MANIFEST_TOML`, `XBLOB_CREATE_RESPONSE_V0`).
- `createRouterWindowOrExit()` — exits 0 if a router already owns the XINTENT selection; otherwise creates the 1×1 router window with `WM_NAME=XCHANNEL_BUSMASTER` and `_NET_WM_PID`.
- `advertiseRouterWindowAndSelections()` — sets selection owner for `XCHANNEL`, `XINTENT`, `XBLOB_X_SERVER_LOCAL_BLOB_HOST`, `XBLOB_X_SERVER_LOCAL_XBLOB_HOST`; writes router window ID into root properties.
- `processDispatchedClientMessage()` / `applySecurityDecision()` — parse frame, run `policyEngine.checkXSecurePolicy`, then `accept`/`401`/`404`/`disconnect`.
- `handleRouterClientMessage()` — resolve atom name, look up handler, enqueue a per-client task.
- `handleLifecycleEvent()` — `CreateNotify`/`PropertyNotify` (MATCHBOX_TOML, SERVICE_MANIFEST_TOML) trigger TOML parsing; `DestroyNotify` triggers `xintentUnregisterWindow` + `xblobUnlinkWindow` + `xaudioUnregisterWindow`.
- `startRouter()` — top-level: builds dispatch table, enables root substructure notify, installs the `rawX.on('event')` listener, does initial `getAllMatchboxToml()`, then advertises.
- `enqueueClientTask(clientId, taskFn, ctx)` — per-client FIFO promise chain, each task run inside `alStorage` with client context; errors are logged, not thrown.

## Dependencies
- Imports:
  - `server-tools` (`Logger`, `alStorage`),
  - `./index` (the X connection singleton),
  - `x11-promises/xintent` (atom helpers, `init`, `connectToRouter`, `widString`, `frameDesc`),
  - `./xintent-router`, `./xblob`, `./xaudio`,
  - `../cool-intent-router` (the XSecure `policyEngine`).
- Used by: `xbus-daemon/index.js` (`require('./server')`).

## Notes
- Losing the `XINTENT` selection (`SelectionClear`) means another router took over; the daemon logs and exits 0 (single-instance semantics).
- `policyEngine.checkXSecurePolicy` is optional at runtime (`typeof === 'function'` guard) — if absent, all frames are auto-`accept`ed.
- The router window listens for `PropertyChange` on itself and `SubstructureNotify` on root.
