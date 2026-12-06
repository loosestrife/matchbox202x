# cool-notifications — zenity alert-dialog service for `ui.Alert` intents on the X session bus

## Overview
`cool-notifications` is a new top-level XINTENT service that is the human-visible sink for `ui.Alert` intents. It runs as a small X client daemon: it opens a 1×1 service window carrying a `MATCHBOX_TOML` property that declares `[intents] "ui.Alert" = true`, so `xbus-daemon` routes every `ui.Alert` frame that is not intercepted by an intent policy to that window. Each alert becomes a `zenity` dialog (severity → `--info`/`--warning`/`--error`, title, text, `--no-markup`), and — when the request kept an XINTENT channel open — the outcome (`ok`/`dismissed`/`error`) is sent back over the channel as a final `ui.AlertResponse` event. The canonical producer is `cool-blob-host`, which emits a `ui.Alert` (severity `warning`, "XBlob Slow Path Active") when a blob transfer falls back from the SSH ControlMaster fast path to the slow X11-property transport.

## Key files
- [`index.js`](../files/cool-notifications/index.js.md) — entry point: X client + router connect, the `ui.Alert` handler window, the zenity dialog, and the `ui.AlertResponse` channel reply.
- [`matchbox.toml`](../files/cool-notifications/matchbox.toml.md) — TPS manifest: app identity and the `ui.Alert` intent entry (`invocation = "X11"`, `exec = "bun index.js"`).

## Architecture / how it works
1. **Launch** (`matchbox.toml`): a `sys.Launch` intent (`package: "cool-notifications"`, `intendedIntent: "ui.Alert"`) is handled by the lighter's `intent-dispatcher.js` `handleSysLaunch`, which spawns the manifest's `exec` (`bun index.js`) with cwd = the package directory; the test harnesses spawn it directly with a mock `ZENITY_BIN`.
2. **Registration** (`index.js`): `x11.createClientWithPromises()` → `xintent.connectToRouter(X, root, 10000)` (exit 1 if the router is absent) → `xintent.createClientWindow(X, root, 'cool-notifications')` → `X.ChangeProperty` sets `WM_NAME = "COOL_NOTIFICATIONS"` and the `MATCHBOX_TOML` property (an inline JS constant, not the on-disk file). `xbus-daemon`'s registry aggregates client `MATCHBOX_TOML` window properties into `AGGREGATE_TOML` and learns that this window handles `ui.Alert`.
3. **Receive**: the `rawX` event pump filters `ClientMessage`s (type 33) addressed to its own window with `message_type` = `XINTENT_INTENT_V0`, parses them with `xintent.parseXIntentIntentV0` (`unlinkPayloadBlob: true`), and takes the intent name from `payload.intent || payload.action || payload.data?.intent`; non-`ui.Alert` frames are ignored.
4. **Display**: `showZenityAlert` spawns `$ZENITY_BIN || 'zenity'` with the severity flag, `--title` (default `Matchbox Alert`), `--text` (`message` || `text` || stringified payload), and `--no-markup`, with `stdio: 'ignore'`; exit 0 → `ok`, non-zero → `dismissed`, spawn failure → `error`.
5. **Reply**: if the request carried a channel and its control word did not already have `FIN` set, `xintent.sendXIntentEventV0` sends the router a final frame on that channel — `controlWord: xintent.FIN`, `payload: { event: 'ui.AlertResponse', disposition: 'final', ...result }`.

## Run / build / test
- Run: `bun index.js` (the `[intents."ui.Alert"] exec` in `matchbox.toml`); requires a live `xbus-daemon` router (10s wait) and a `zenity` binary on `PATH` (override with `ZENITY_BIN`).
- No build step; no in-module test files.
- Tests: `tests/test_xblob_numa_multihop.js` (test B: slow X11-property fallback → `ui.Alert` → routed by xbus-daemon → cool-notifications → zenity invoked with `warning`) and `tests/test_intent_routing_policies.js` (routing under the default `cool-intent-router` policy, interception by `paperclip-intents`/`purple-monkey-intents` via `--replace`, and routing restored when switched back); run via `tests/run_all_tests.sh`.

## Dependencies
- Depends on: monorepo modules `x11-promises` (`x11-promises.js` `createClientWithPromises`; `xintent` `init`/`connectToRouter`/`createClientWindow`/`parseXIntentIntentV0`/`sendXIntentEventV0`/`FIN`) and `server-tools` (`Logger`); at runtime, `xbus-daemon` (router window that receives and forwards frames), the `cool-service-lighter` intent-dispatcher (launch via `sys.Launch`), and the external `zenity` binary.
- Depended on by: nothing in the repo imports it (no importers; it is discovered at runtime via the window's `MATCHBOX_TOML` property). Spawned by the test harnesses listed above. `index.js` is listed in the `modules` sync manifest (line 87).

## Notes
- The handled intent is `ui.Alert` (confirmed in source): both the inline `MATCHBOX_TOML` and the explicit `intentName !== 'ui.Alert'` gate in `index.js`.
- The on-disk manifest and the on-bus window property are two separate declarations of the same handler; the on-bus one is what `xbus-daemon` routes on.
- Per AGENTS.md, XBlobs must be natted at bridges and in the runtime for migrated XHtml cards and can only be sent in the blob fields of messages; this module parses with `unlinkPayloadBlob: true`, so any blob an alert carries is freed at the router after parsing.
- Intent policies can take over `ui.Alert`: `paperclip-intents` (Clippy popup) and `purple-monkey-intents` (Bonzi TTS speech) both intercept it under `--replace`, and `cool-intent-router` restores routing to cool-notifications when switched back (`tests/test_intent_routing_policies.js`).
