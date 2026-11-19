# cool-intent-router/index.js

## Purpose
The XIntent Policy Engine & Rerouter. It evaluates XSecure security policy for inbound `bus.RouteIntent` requests issued by the bus (xbus-daemon), and implements the channel-management commands (`bus.ListChannels`, `bus.RedirectIntent`, `bus.CloseChannel`) that back the "Super-I" intent redirection flow.

## Role in the architecture
This is the policy layer of the intent bus. It is loaded as a module by the bus daemon (`xbus-daemon/server.js` calls `checkXSecurePolicy`, `xbus-daemon/xintent-policy.js` calls `handleRouteIntent`) so that every routed intent can be accepted/dropped and retargeted. It also runs standalone as its own X11 client (`require.main === module`): it connects to the router window, opens an `xintent-policy-engine` client window, and advertises its `matchbox.toml` on that window so the daemon discovers it. `cool-service-lighter/daemon-launcher.js` auto-spawns this `index.js` when lighter boots.

## Key exports / API
- `checkXSecurePolicy`, `rules`, `authentication` — re-exported from `./xsecure` (the XSecure firewall).
- `handleRouteIntent(req)` — async. Input `{requestId, senderApp, requestedIntent, payload, availableTargets}`; builds a security context and calls `checkXSecurePolicy`. Returns `{requestId, decision, targetApp, modified:null}`. If policy is `drop`/`401`/`404` returns that decision with `targetApp:null`; otherwise returns `accept` with `targetApp` from `payload.app`, falling back to `availableTargets[0]`.
- `handleListChannels(activeChannels)` — returns `{event:'bus.ListChannelsResponse', channels}`.
- `handleRedirectIntent(channelId, newTargetApp, redirectFn)` — calls `redirectFn(channelId, newTargetApp)` if provided; returns `bus.RedirectIntentResponse`.
- `handleCloseChannel(channelId, reason, closeFn)` — calls `closeFn(channelId)` if provided; returns `bus.CloseChannelResponse`.
- Standalone mode: `xintent.connectToRouter` → `createClientWindow('xintent-policy-engine')`; writes `matchbox.toml` under atom `MATCHBOX_TOML`; on ClientMessage (`ev.type===33`) of `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0`, dispatches `bus.RouteIntent` / `bus.ListChannels` / `bus.RedirectIntent` / `bus.CloseChannel` / `sys.RerouteIntent` and replies via `sendXIntentEventV0`. `sys.RerouteIntent` is gated by `checkXSecurePolicy` keyed on the sender window.

## Dependencies
- Imports: `./xsecure` (`checkXSecurePolicy`, `rules`, `authentication`), `../server-tools` (`Logger`). Standalone-only: `../x11-promises/x11-promises` (`createClientWithPromises`), `../x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `sendXIntentEventV0`, `atoms`, `widString`).
- Used by: `xbus-daemon/server.js` (module require; `checkXSecurePolicy`), `xbus-daemon/xintent-policy.js` (module require; `handleRouteIntent`); auto-launched by `cool-service-lighter/daemon-launcher.js` (`spawnRuntime` on `index.js`); listed in the `modules` sync manifest (line 1).

## Notes
- ClientMessage is X event type 33; the standalone handler only acts on that type plus the two XINTENT V0 atoms.
- Decision vocabulary: `accept` / `drop` / `401` / `404`; the bus's `applySecurityDecision` treats `401`/`404` as reject-with-handler and `disconnect` as teardown (see `xbus-daemon/server.js`).
- `handleRedirectIntent`/`handleCloseChannel` take an optional `*Fn` callback; in standalone mode it is not supplied, so `success` is `false` there — the actual channel mutation happens inside the bus daemon, not in this module.
- The standalone branch reads `matchbox.toml` from its own directory and publishes it, so the on-disk TOML and the advertised window manifest are the same bytes.
