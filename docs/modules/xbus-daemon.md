# xbus-daemon — Low-level X11, XChannel, XBlob & XAudio "Busmaster" daemon

## Overview
The xbus-daemon is the "Busmaster" of matchbox202x: a single-instance X11 client process that turns raw X11 `ClientMessage` traffic into the platform's IPC protocols (XINTENT, XChannel, XBLOB, XAudio). It is the core of the session bus that all other components ride on — endpoints read `$DISPLAY`, and this daemon is the router/registry they talk to. It implements the platform's design points: "single control, multiple data", "membership is the connection" (window destroy = auto-cleanup, no keepalives), and "Inspectable TOML Configurations" (a live aggregate TOML published on the router window for `xprops`).

## Key files
- `xbus-daemon/index.js` — Entry point: opens the `x11-promises` connection, pre-allocates the `routerWin` XID, and re-exports the shared X connection singleton used by every other module.
- `xbus-daemon/server.js` — The event loop: interns protocol atoms, builds the atom→handler dispatch table, creates/advertises the router window and X selections, runs XSecure policy per frame, and manages per-client FIFO task queues.
- `xbus-daemon/xintent-router.js` — The intent router: resolves/creates XChannels, applies routing policy, dispatches to service windows, and implements the full XHTML live-migration protocol (cork → commit → flush, channel redirection, XBlob NAT).
- `xbus-daemon/xchannel.js` — The XChannel registry: allocates/tracks bidirectional channels, plus cork + migrate support for live migration.
- `xbus-daemon/xblob.js` — The XBlob message surface: all `XBLOB_*_V0` ClientMessage handlers (create/grant/unlink/transfer/broadcast/stream-closed/soft-link/host) and blob-event corking.
- `xbus-daemon/xblob-ops.js` — The XBlob registry data plane: `xblobRegistry` state plus create/grant/unlink/transfer/migrate/NAT-alias ops.
- `xbus-daemon/xblob-gc.js` — XBlob garbage collection and `XBLOB_DESTRUCTOR_V0` destructor notify; defines client identity via the XID resource-mask.
- `xbus-daemon/xintent-registry.js` — Service-discovery registry: parses `MATCHBOX_TOML` / `SERVICE_MANIFEST_TOML` into intent/lighter/window/audio registries.
- `xbus-daemon/xintent-policy.js` — Routing-policy evaluator: consults XSecure, selects the target service window (incl. `host:app`), and queues + launches a lighter service when no running window matches — including a requested target that is launchable via lighter but not yet running.
- `xbus-daemon/xintent-cleanup.js` — Destroyed-window cleanup: prunes registries, cancels/closes channels, re-forwards orphaned intents.
- `xbus-daemon/toml-parser.js` — Builds the aggregate service TOML digest, publishes it as a router-window property, and does the initial full-tree window scan.
- `xbus-daemon/xaudio.js` — XAudio handler: enumerates audio outputs and routes play/control frames to the session's active XAudioSink window.

## Architecture / how it works
`index.js` boots the X connection and `routerWin`, then `server.js` takes over. `server.js` builds the dispatch table and installs a `rawX.on('event')` listener; every incoming `ClientMessage` is parsed, passed through `policyEngine.checkXSecurePolicy` (auto-accept if the engine is absent), and enqueued into a per-client FIFO promise chain. Window lifecycle events (`CreateNotify`/`PropertyNotify` on `MATCHBOX_TOML`/`SERVICE_MANIFEST_TOML`, `DestroyNotify`) drive registry parse/unparse in `xintent-registry.js` and cleanup in `xintent-cleanup.js`. The control plane is `xintent-router.js`: `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0` frames resolve or create a channel in `xchannel.js`, `xintent-policy.js` selects the target service window (or queues + launches a lighter package), and the frame is forwarded to the handler window. The data plane is the XBlob subsystem: `xblob.js` handlers mutate the `xblobRegistry` in `xblob-ops.js` (reference-counted `links`/`softLinks`/`hosts`), and `xblob-gc.js` drops a blob when no references remain. For XHTML live-migration, the router corks channels and blob events, then on commit migrates channels/blobs, mints XBlob NAT aliases, and uncorks/flushes — keeping blob fields valid across the move per the monorepo rule.

## Run / build / test
- Entry point: `xbus-daemon/index.js` (a plain Node `require('./server')` bootstrapper — run with `node xbus-daemon/index.js` or `bun xbus-daemon/index.js`). There is no dedicated npm script; it rides the environment (`$DISPLAY`/`$XAUTHORITY`) like any X client.
- It is a control-plane-only daemon: it holds blob metadata and routing state but no payload bytes, and it does not open a TCP port — all traffic is X11 `ClientMessage` on the session display.
- Single-instance: if it detects another router already owns the `XINTENT` selection (at boot or via `SelectionClear`) it logs and exits 0.
- Tests: `tests/test-xblob.js` exercises the XBlob subsystem (`xblob.js`); `tests/run_all_tests.sh` drives the test suite.

## Dependencies
- Depends on: `cool-intent-router` (the XSecure `policyEngine` / `handleRouteIntent`), `server-tools` (`Logger`, `alStorage`), `x11-promises` (X11 client + xintent atoms/frames), and `@iarna/toml` (TOML parse/stringify).
- Depended on by: the rest of the session — `cool-service-lighter` (advertises services via `MATCHBOX_TOML`/`SERVICE_MANIFEST_TOML` and claims the `XBLOB_HOST_<hostname>` blob host), XHTML runtimes (live-migrate cards through the router), and `tests/`.

## Notes
- The router window is a 1×1 window with `WM_NAME=XCHANNEL_BUSMASTER`; it owns the `XCHANNEL`, `XINTENT`, `XBLOB_X_SERVER_LOCAL_BLOB_HOST`, and `XBLOB_X_SERVER_LOCAL_XBLOB_HOST` selections, and writes its own ID to root properties.
- `policyEngine` is optional at runtime (`typeof === 'function'` guard); without it, all frames are auto-accepted and routing falls back to target-app matching.
- Client identity for grant/transfer authorization is derived purely from XID bit layout: two windows are the same X client if their XIDs agree above the display's `resource_mask` (`xblob-gc.sameClient`).
- Per the monorepo rule, XBlobs must be NATted at bridges and in the runtime for migrated XHTML cards, so they travel only in the blob fields of messages; the router's NAT aliases (`linkBlobAlias`) are what keep those blob fields valid across a migration.
- Migration acks (`sys.ChannelRedirectResponse` / `sys.XBlobTransferredResponse`) time out at 800 ms and resolve `{ timedOut: true }` rather than throwing.
- The aggregate service digest is published as a `STRING` property (`AGGREGATE_TOML`) on the router window so the live system is inspectable with `xprops`.
- `XBLOB_CREATE_RESPONSE_V0` is the one frame the daemon writes by hand: a raw 32-byte `X.SendEvent` buffer (blobId at offset 16, cookie at 20) rather than the normal `XClientMessage` helper, so those offsets are load-bearing.
- A requested target app that is launchable via lighter but not yet running does not fall back to the first registered service: `selectTargetServiceEntry` returns no match, so the frame is queued and a `sys.Launch` fires to start the app.
