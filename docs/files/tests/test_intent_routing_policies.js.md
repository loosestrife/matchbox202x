# tests/test_intent_routing_policies.js

## Purpose
Integration test for pluggable X11 intent routing policy daemons — external processes that claim the `XINTENT_POLICY_ROUTER` manager selection and decide where the bus sends intents. Covers: (1) `cool-intent-router` default policy (first-handler routing + `ui.Alert` → `cool-notifications`), (2) `paperclip-intents --replace` ICCCM takeover (Clippy chooser picks `handler-beta`, cancel drops the intent, Clippy `ui.Alert` popup), (3) `purple-monkey-intents --replace` takeover (shaped X11 mascot window, Bonzi TTS speech without recursion, Bonzi `ui.Alert`, `XdndAware` v5 file drop → `fs.SendTo`), and (4) switching back to `cool-intent-router --replace` restoring `cool-notifications`.

## Role in the architecture
Covers the `XINTENT_POLICY_ROUTER` seam: `xbus-daemon` queries the selection owner with `bus.RouteIntent` frames (falling back to its in-process XSecure engine when no daemon is online), and `cool-service-lighter/daemon-launcher.js` can auto-launch the resolved `intent-router` provider. This test exercises the standalone/ICCCM side — the policy daemons run as their own X11 clients, take the selection over from each other with `--replace` (each previous daemon must exit on `SelectionClear`), and intercept `ui.Alert` so it never reaches `cool-notifications` while they are active. The in-process mock services (`handler-alpha`, `handler-beta`, `mock-tts`, `file-receiver-app`) are real bus participants (client windows + `MATCHBOX_TOML` manifests), so routing decisions are observed end-to-end.

## Key exports / public API
No exports — standalone script. Internal helpers:
- `spawnProc(scriptRelPath, args, envExtra)` — `spawn('bun', [script, ...args])`, tracked for cleanup.
- `cleanup()` — SIGTERMs all children.
- `waitFor(fn, timeoutMs = 8000, label)` — 80 ms poll until truthy.
- `waitForExit(proc, timeoutMs = 5000, label)` — resolves a child's exit code.
- `registerMockService(X, rawX, root, routerWin, {id, intentsToml, onIntent})` — creates a client window, writes a `MATCHBOX_TOML` property (`[app] id` + `[intents]` TOML), and listens for `XINTENT_INTENT_V0` ClientMessages addressed to that window, parsed with `parseXIntentIntentV0({unlinkPayloadBlob: true})`.

## Behavior
0. **Sprite unit check** — `renderMascotBuffer({state:'idle'})` vs `({state:'holding-doc'})` from `purple-monkey-intents/sprite`: each has > 50 X11 SHAPE cutout rects and the two BGRX buffers differ visually.
1. **Setup** — spawn `xbus-daemon/index.js`, `cool-blob-host/index.js` (local), `cool-notifications/index.js` — each with a fake `ZENITY_BIN` bash script that logs its argv to a temp file (the Clippy one branches on a mode file: `cancel` → exit 1, `pick-beta` → prints `handler-beta`, `accept` → exit 0; the Bonzi one prints `file-receiver-app`); register the 4 in-process mock services; wait for `AGGREGATE_TOML` on `routerWin` to include all 5 participants.
2. **Test 1, `cool-intent-router`** — asserts it owns `XINTENT_POLICY_ROUTER`; `demo.Ping` (txId 1) reaches only `handler-alpha` (first-handler default); `ui.Alert` "Cool Alert" lands in the cool-notifications zenity log.
3. **Test 2, `paperclip-intents --replace`** — cool-intent-router must exit on `SelectionClear` and a new window owns the selection; `demo.Ping` (seq 2) is routed to `handler-beta` via the Clippy chooser, `demo.Ping` (seq 3) in `cancel` mode reaches neither handler (dropped), and `ui.Alert` "Clippy Tip" appears in the Clippy zenity log while the cool-notifications log is unchanged.
4. **Test 3, `purple-monkey-intents --replace`** — paperclip exits, new owner; `demo.Ping` (seq 4) reaches `handler-alpha` and `mock-tts` receives the Bonzi routing speech containing `demo.Ping` (TTS does not recurse back into the router); `ui.Alert` "Banana Alert" is spoken by `mock-tts` and not delivered to cool-notifications; then `createMascotWindow(...)` (from `purple-monkey-intents/mascot-window`) must advertise `XdndAware` v5 on `mascotWin`, start `idle`, and `handleDroppedFilePaths([sampleDropFile])` must pick `file-receiver-app` (via the Bonzi zenity chooser), deliver `fs.SendTo` with a non-zero `dataBlob` (the dropped file as an XBlob), and return to `idle`.
5. **Test 4, switch back** — `cool-intent-router --replace`: Bonzi exits, a new owner takes the selection, and `ui.Alert` "Back To Cool" reaches cool-notifications again.
Cleanup (`finally`): SIGTERM children, unlink all temp files, exit 0 (success path); an unhandled rejection prints `TEST FAILED:` and exits 1.

## Dependencies
- Imports:
  - Node built-ins: `assert`, `child_process` (`spawn`), `fs`, `os`, `path`.
  - `x11-promises/x11-promises` (`require('../x11-promises/x11-promises')`): `createClientWithPromises()` → `{X, rawX, root}`.
  - `x11-promises/xintent` (`require('../x11-promises/xintent')`): `connectToRouter`, `createClientWindow`, `getLocalHostname`, `parseXIntentIntentV0`, `sendXIntentEventV0`, `sendXIntentIntentV0`, `SYN`, `FIN`.
  - `purple-monkey-intents/sprite` (`require('../purple-monkey-intents/sprite')`): `renderMascotBuffer`.
  - `purple-monkey-intents/mascot-window` (`require('../purple-monkey-intents/mascot-window')`): `createMascotWindow`.
  - Spawned services (via `bun`): `xbus-daemon/index.js`, `cool-blob-host/index.js`, `cool-notifications/index.js`, `cool-intent-router/index.js` (×2), `paperclip-intents/index.js --replace`, `purple-monkey-intents/index.js --replace`.
- Used by:
  - Nothing — standalone; not invoked by `tests/run_all_tests.sh` (run with `bun tests/test_intent_routing_policies.js`).
  - Referenced in `docs/modules/paperclip-intents.md`, `docs/modules/purple-monkey-intents.md`, `docs/modules/cool-notifications.md` (Tests).

## Notes
- The fake `ZENITY_BIN` scripts make the test hermetic — no real `zenity` install is needed; each daemon's popup behavior is asserted purely from the logged argv.
- Env: common `XBLOB_HOSTNAME` = `xintent.getLocalHostname()`, `XBLOB_SOCKET_PATH` = a pid-suffixed `$TMPDIR` socket; the mascot check temporarily overrides the test process's own `ZENITY_BIN`.
- The hot-swap assertions are the ICCCM contract: after each `--replace`, the previous daemon's process must exit on `SelectionClear` (`waitForExit`, 5 s) and a *different* window must own `XINTENT_POLICY_ROUTER`.
- `main()` exits 0 in its `finally` on the success path; only the top-level `.catch` exits 1.
