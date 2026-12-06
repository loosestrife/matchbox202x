# xbus-daemon/xintent-policy.js

## Purpose
The routing-policy evaluator: consults policy to accept/reject/handle an intent (first an external policy daemon, then the local XSecure policy engine), selects the concrete target service window (supporting `host:app` qualified app IDs), and — when no running service matches — queues the intent and launches a lighter service.

## Role in the architecture
Sits between raw XINTENT frames and dispatch. It is the bridge from xbus-daemon into two policy surfaces: an **external policy daemon** (any window claiming the `XINTENT_POLICY_ROUTER` selection, e.g. a standalone `cool-intent-router`), queried per-route via `bus.RouteIntent`/`bus.RouteIntentResponse` intent frames, and the in-process `../cool-intent-router` `policyEngine` as fallback. It is also the bridge into the lighter/service-launch path. The router (`xintent-router.js`) calls `evaluateRoutePolicy` for every intent that isn't already riding an open channel, passing the `intentRegistry`/`windowRegistry`/`lighterRegistry` maps, the `intentsAwaitingServicesQueue`, the `sys.Launch` send primitives, and the X connection + router window.

## Key exports / API
- `evaluateRoutePolicy(ctx)` → one of:
  - `{ status: 'handled', decision, handledBy, responsePayload }` — the policy engine/daemon handled the intent directly (no routing to a service window); the router replies to the sender with `responsePayload` if present.
  - `{ status: 'rejected', decision }` — policy returned `drop`/`401`/`404`.
  - `{ status: 'matched', selectedEntry, targetAppId }` — a service window was chosen.
  - `{ status: 'launching' }` — no running service matched (or the intent has no registry entries); frame queued and a lighter launch was triggered.
- `resolvePolicyResponse(parsedPayload)` — resolves a pending external-policy request whose payload `requestId` matches; returns whether a waiter existed. Called by the router for `bus.RouteIntentResponse` frames (and any payload carrying `requestId` + `decision`).
- `cancelPendingPolicyRequestsForWindow(destroyedWin)` — resolves `null` for every pending request whose policy window was destroyed (called from `xintentUnregisterWindow`).
- `getActivePolicyRouterWindow(X)` — returns the owner of the `XINTENT_POLICY_ROUTER` selection (interning/caching the atom), or `0`.
- Internal helpers:
  - `queryExternalPolicyDaemon(...)` — sends `bus.RouteIntent` as an `XINTENT_INTENT_V0` frame (SYN, channel 0) to the policy window, carrying `requestId` (`policy-<ts>-<seq>`), `senderApp`, `senderWin`, `requestedIntent`, `payload`, `availableTargets`, `launchableTargets`; parks the Promise in `pendingPolicyRequests` keyed by `requestId`; resolves `null` on timeout (`INTENT_POLICY_TIMEOUT_MS` env, default 30000 ms) or send failure.
  - `queryPolicyEngineDecision(...)` — queries the external policy daemon first when the policy window is active, the intent is not `bus.RouteIntent` itself, and neither window is the sender or the router; falls back to `policyEngine.handleRouteIntent({ requestId: payloadBlob, senderApp, requestedIntent, payload, availableTargets, launchableTargets })`.
  - `isRejectedDecision(decision)` — `drop`/`401`/`404`.
  - `parseHostQualifiedAppId(targetAppId)` — splits `host:pkg` into `{ targetHost, targetPkg }`.
  - `matchesAppIdOrPkg(appObj, targetAppId, targetPkg)`.
  - `selectTargetServiceEntry(registryEntries, windowRegistry, intent, targetAppId, lighterEntries = [])` — prefers `intentRegistry` matches (app id/name, host-qualified), falls back to `windowRegistry`, else the first entry.
  - `selectLighterEntry(lighterEntries, targetAppId)` — picks a lighter package (host+pkg exact, else pkg, else first).
  - `queueAndLaunchService(ctx)` — pushes the frame onto `intentsAwaitingServicesQueue[intent]`; if not already launching, (re)scans TOML if needed and sends `sys.Launch` (`{ computer, package, intendedIntent, targetApp }`) to the chosen lighter window.

## Dependencies
- Imports:
  - `server-tools` (`Logger`),
  - `../cool-intent-router` (the in-process `policyEngine`),
  - `x11-promises/xintent` (`widString`, `atoms.XINTENT_POLICY_ROUTER`).
- Used by: `xbus-daemon/xintent-router.js` (`evaluateRoutePolicy`, `resolvePolicyResponse`, `cancelPendingPolicyRequestsForWindow`).

## Notes
- The external policy daemon is discovered dynamically per route via the `XINTENT_POLICY_ROUTER` selection (interned as a non-dispatch atom by `server.js`); if no window claims it, policy degrades to the in-process engine with no per-route X traffic.
- Pending policy requests are keyed by `String(requestId)`; a timeout or destroyed policy window resolves `null`, which makes routing fall through to target-app matching rather than stalling.
- `targetAppId` is resolved from the policy decision's `targetApp`, else `parsedPayload.app` / `parsedPayload.targetApp`.
- `availableTargets` is derived from the `app.id` of each `intentRegistry` entry for the intent; `launchableTargets` is derived from the `packageName`/`name` of each `lighterRegistry[intent]` entry, and both are passed to whichever policy surface decides.
- If the in-process policy engine has no `handleRouteIntent` function and no external daemon answers, the decision is `null` and routing proceeds on target-app matching alone.
- When a specific `targetAppId` is requested and no running window matches, `selectTargetServiceEntry` checks `lighterEntries` (the lighter launchable registry for that intent); if the target is launchable it logs "not running yet but is launchable via lighter" and returns `null` instead of falling back to `registryEntries[0]`.
- `evaluateRoutePolicy` passes `ctx.lighterRegistry?.[intent] || []` as those entries; a `null` result (launchable-but-not-running) falls through to `queueAndLaunchService`, so the lighter launcher starts the app instead of misrouting the frame to an arbitrary already-running service.
