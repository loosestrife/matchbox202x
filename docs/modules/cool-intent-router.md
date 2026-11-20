# cool-intent-router — XIntent Policy Engine & Rerouter

## Overview
The policy layer of the XINTENT intent bus. It evaluates XSecure security policy for every inbound intent the bus routes and backs the "Super-I" intent-redirection flow (list channels, redirect, close). It is not a launchable service — it is auto-launched as a daemon by `cool-service-lighter/daemon-launcher.js` — and it runs both as a module required by the bus daemon (`xbus-daemon`) and, standalone, as its own X11 client window that advertises its manifest so the daemon can discover it.

## Key files
- `cool-intent-router/index.js` — the policy engine & rerouter: exports `checkXSecurePolicy`, `rules`, `authentication` (re-exported from `./xsecure`) plus `handleRouteIntent`, `handleListChannels`, `handleRedirectIntent`, `handleCloseChannel`; also a standalone X11 client (`xintent-policy-engine` window) that publishes `matchbox.toml` on the `MATCHBOX_TOML` atom and dispatches XINTENT V0 frames.
- `cool-intent-router/xsecure.js` — the XSecure policy evaluator (the repo's "iptables / aws waf" for intents): the static `rules` list, the `authentication` cmdline→user map, and `checkXSecurePolicy` which resolves the sender window's identity (via `_NET_WM_PID` + `/proc/<pid>/cmdline`) and returns `accept`/`drop`/`401`/`404`.
- `cool-intent-router/matchbox.toml` — the TPS package manifest: `[app]` identity (`cool-intent-router` / "XIntent Policy Engine & Rerouter") and a single advertised intent `bus.RouteIntent` (`application/json`); scanned by the intent registry and published on the standalone window.

## Architecture / how it works
1. `xbus-daemon/server.js` calls `checkXSecurePolicy(securityContext, parsed, ev, {X, atoms})` for every handled frame; `xbus-daemon/xintent-policy.js` calls `handleRouteIntent` for routed intents.
2. `handleRouteIntent(req)` builds a security context and calls `checkXSecurePolicy`. It returns `{requestId, decision, targetApp, modified:null}`: on `drop`/`401`/`404` the decision is passed through with `targetApp:null`; otherwise `accept` with `targetApp` from `payload.app`, falling back to `availableTargets[0]`.
3. `checkXSecurePolicy` resolves identity from the network, not a token: it reads the source window's `_NET_WM_PID` (CARDINAL), then `/proc/<pid>/cmdline`, looks the cmdline up in `authentication` (else `user='window'`), and returns the first matching rule's `policy` (default `accept`). With no valid window source it degrades to `user='rando'`.
4. The channel-management commands implement Super-I: `handleListChannels` returns `{event:'bus.ListChannelsResponse', channels}`; `handleRedirectIntent`/`handleCloseChannel` call an optional `redirectFn`/`closeFn` if the caller supplies one and return the matching `*Response`.
5. Standalone mode (`require.main === module`): `xintent.connectToRouter` → `createClientWindow('xintent-policy-engine')`, writes `matchbox.toml` under atom `MATCHBOX_TOML` (so the on-disk TOML and the advertised window manifest are the same bytes), then on ClientMessage (X event type 33) of `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0` it dispatches `bus.RouteIntent` / `bus.ListChannels` / `bus.RedirectIntent` / `bus.CloseChannel` / `sys.RerouteIntent` (the last gated by `checkXSecurePolicy` keyed on the sender window) and replies via `sendXIntentEventV0`.

## Run / build / test
- No build step; plain Node/JS. Start it the way lighter starts it: `bun cool-service-lighter` — `cool-service-lighter/daemon-launcher.js` auto-spawns this `index.js` via `spawnRuntime` at lighter boot (it is not a `sys.Launch` service, and the manifest has no `exec`/`invocation`).
- Prerequisites: a running X11 session (the standalone branch connects to the router window) and Linux `/proc` for identity resolution.
- No test command is documented for this module in the per-file docs.

## Dependencies
- Depends on: `./xsecure` (policy evaluator), `../server-tools` (`Logger`), and standalone-only `../x11-promises/x11-promises` + `../x11-promises/xintent` (client window, XINTENT V0 helpers, atoms).
- Depended on by: `xbus-daemon/server.js` (`checkXSecurePolicy`), `xbus-daemon/xintent-policy.js` (`handleRouteIntent`), `cool-service-lighter/daemon-launcher.js` (auto-launch), `cool-service-lighter/intent-registry.js` (manifest scan), and the `modules` sync manifest.

## Notes
- **Action-string mismatch (verified in `xsecure.js`):** the rules are keyed on `'XIntent.sys.RerouteIntent'`, but current call sites pass different strings — `index.js` passes `'sys.RerouteIntent'` and the bus daemon passes `'<ATOM>:<action>'`. As written the rule list is inert and `checkXSecurePolicy` returns the default `accept`; the `drop`/`401`/`404` paths only fire if a rule is added whose action string matches what callers send.
- `user` is limited to `'window'` (valid `_NET_WM_PID`), an `authentication` cmdline key, or `'rando'` (no window source); the `*` wildcard rule is matched literally, not via glob (`globMatch` exists but is unused).
- `options.X`/`context.X` supply the X client; `options.atoms`/`context.atoms` supply the atom table, defaulting to the shared `x11-promises/xintent` atoms.
- `/proc` cmdline lookup is Linux-specific; on failure it logs a warn and degrades to the `window`/`rando` users rather than erroring.
- In standalone mode the `*Fn` callbacks are not supplied, so `handleRedirectIntent`/`handleCloseChannel` report `success:false` — actual channel mutation happens inside the bus daemon, not here.
