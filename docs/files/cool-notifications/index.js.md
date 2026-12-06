# cool-notifications/index.js

## Purpose
Entry point of the `cool-notifications` XINTENT service (run as `bun index.js` per its `matchbox.toml`). It registers a client window on the X session bus as the `ui.Alert` intent handler and displays a `zenity` dialog for every alert it receives.

## Role in the architecture
The human-visible alert sink of the XINTENT bus. `xbus-daemon` routes inbound `XINTENT_INTENT_V0` frames to registered handler windows based on each client's `MATCHBOX_TOML` window property (aggregated into `AGGREGATE_TOML`); this module writes an inline `MATCHBOX_TOML` constant onto its window declaring `[intents] "ui.Alert" = true`, so any `ui.Alert` intent that is not intercepted by an intent policy (the `cool-intent-router` policy engine) is forwarded here. The canonical producer is `cool-blob-host/alert.js`, which emits a fire-and-forget `ui.Alert` (severity `warning`, "XBlob Slow Path Active") when a blob transfer falls back from the SSH ControlMaster fast path to the slow X11-property transport.

## Key exports / public API
- Script entry (no `module.exports`).
- Module level: `logger` (`new Logger({ module: 'cool-notifications' })`), `xintent.init({ logger: new Logger({ module: 'libxintent' }) })` invoked at load, `logger.setProjectName('cool-notifications')`.
- `MATCHBOX_TOML` — inline TOML string constant written to the window property: `[app] id = "cool-notifications"` plus `[intents] "ui.Alert" = true`.
- `severityToZenityFlag(severity)` — `'error'` → `--error`; `'warning'`/`'warn'` → `--warning`; anything else → `--info`.
- `showZenityAlert(payload)` — Promise; spawns zenity; resolves `{status: 'ok' | 'dismissed', exitCode}` or `{status: 'error', message}`.
- `startNotifications()` — boot + event loop (see Behavior).

## Behavior
1. **Boot**: `x11.createClientWithPromises()` → `xintent.connectToRouter(X, root, 10000)`; on failure `logger.error('Could not connect to xbus-daemon routerWin')` + `process.exit(1)`. Then `xintent.createClientWindow(X, root, 'cool-notifications')` (1×1 window, `PropertyChange` event mask, `_NET_WM_PID`, `WM_CLASS`), and `X.ChangeProperty` sets `WM_NAME = "COOL_NOTIFICATIONS"` (format 8/STRING) and the `MATCHBOX_TOML` property.
2. **Event pump**: `rawX.on('event')` filters for `ClientMessage` (type 33) addressed to its own window with `message_type` = the `XINTENT_INTENT_V0` atom, then `xintent.parseXIntentIntentV0(X, routerWin, ev, { unlinkPayloadBlob: true })`.
3. **Dispatch**: the intent name is taken from `payload.intent || payload.action || payload.data?.intent`; anything other than `ui.Alert` is silently ignored.
4. **Dialog**: `showZenityAlert` — severity flag, `title = payload.title || 'Matchbox Alert'`, `text = payload.message || payload.text || JSON.stringify(payload)`, binary `$ZENITY_BIN || 'zenity'`, args `[flag, '--title', title, '--text', text, '--no-markup']`, spawned with `stdio: 'ignore'`. `close` with code 0 → `ok`, non-zero → `dismissed` (user closed the dialog); spawn `error` → `error`.
5. **Reply**: if the request carried a channel and its control word did not already have `FIN` set, sends `xintent.sendXIntentEventV0(X, routerWin, { targetWin: routerWin, senderWin: win, channel, controlWord: xintent.FIN, payload: { event: 'ui.AlertResponse', disposition: 'final', ...result } })` — the channel is closed with the zenity outcome.
6. **Errors**: per-frame `catch` logs `Error handling ui.Alert: ...`; top-level `startNotifications().catch` → `console.error` + `process.exit(1)`.

## Dependencies
- Imports: `child_process` (`spawn`), `../x11-promises/x11-promises` (`createClientWithPromises`), `../x11-promises/xintent` (`init`, `connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `sendXIntentEventV0`, `FIN`), `../server-tools` (`Logger`).
- Used by: nothing in the repo imports it. It is launched as `bun index.js` — by the lighter's `intent-dispatcher.js` `handleSysLaunch` (a `sys.Launch` intent with `package: "cool-notifications"` and `intendedIntent: "ui.Alert"` resolves `matchbox.toml`'s `[intents."ui.Alert"].exec` with cwd = the package dir) and by the test harnesses (`tests/test_xblob_numa_multihop.js` and `tests/test_intent_routing_policies.js` spawn `cool-notifications/index.js` directly with a mock `ZENITY_BIN`). Listed in the `modules` sync manifest (line 87).

## Notes
- The window property `MATCHBOX_TOML` is built from the inline JS string constant, not from the on-disk `matchbox.toml`; the on-disk manifest is what the package registries scan, the inline string is what `xbus-daemon` sees on the bus (both declare the same `ui.Alert` handler).
- `--no-markup` prevents zenity from interpreting Pango markup in alert text.
- `unlinkPayloadBlob: true` (the parse default) frees any payload blob at the router after parsing — per AGENTS.md XBlobs are natted at bridges and in the runtime and can only ride in the blob fields of messages; in practice these small JSON alerts carry no blob at all.
- A non-zero zenity exit is reported as `dismissed`, not `error`; only a spawn failure (e.g. `ZENITY_BIN` missing) is `error`.
