# xbus-daemon/xintent-policy.js

## Purpose
The routing-policy evaluator: consults the XSecure policy engine to accept/reject an intent, selects the concrete target service window (supporting `host:app` qualified app IDs), and — when no running service matches — queues the intent and launches a lighter service.

## Role in the architecture
Sits between raw XINTENT frames and dispatch. It is the bridge from xbus-daemon into `../cool-intent-router` (the policy/XSecure engine) and into the lighter/service-launch path. The router (`xintent-router.js`) calls `evaluateRoutePolicy` for every intent that isn't already riding an open channel, passing the `intentRegistry`/`windowRegistry`/`lighterRegistry` maps, the `intentsAwaitingServicesQueue`, and the `sys.Launch` send primitives.

## Key exports / API
- `evaluateRoutePolicy(ctx)` → one of:
  - `{ status: 'rejected', decision }` — policy engine returned `drop`/`401`/`404`.
  - `{ status: 'matched', selectedEntry, targetAppId }` — a service window was chosen.
  - `{ status: 'launching' }` — no running service matched (or the intent has no registry entries); frame queued and a lighter launch was triggered.
- Internal helpers:
  - `queryPolicyEngineDecision(...)` — calls `policyEngine.handleRouteIntent({ requestId: payloadBlob, senderApp, requestedIntent, payload, availableTargets })`.
  - `isRejectedDecision(decision)` — `drop`/`401`/`404`.
  - `parseHostQualifiedAppId(targetAppId)` — splits `host:pkg` into `{ targetHost, targetPkg }`.
  - `matchesAppIdOrPkg(appObj, targetAppId, targetPkg)`.
  - `selectTargetServiceEntry(registryEntries, windowRegistry, intent, targetAppId, lighterEntries = [])` — prefers `intentRegistry` matches (app id/name, host-qualified), falls back to `windowRegistry`, else the first entry.
  - `selectLighterEntry(lighterEntries, targetAppId)` — picks a lighter package (host+pkg exact, else pkg, else first).
  - `queueAndLaunchService(ctx)` — pushes the frame onto `intentsAwaitingServicesQueue[intent]`; if not already launching, (re)scans TOML if needed and sends `sys.Launch` (`{ computer, package, intendedIntent, targetApp }`) to the chosen lighter window.

## Dependencies
- Imports:
  - `server-tools` (`Logger`),
  - `../cool-intent-router` (the `policyEngine`),
  - `x11-promises/xintent` (`widString`).
- Used by: `xbus-daemon/xintent-router.js` (`evaluateRoutePolicy`).

## Notes
- `targetAppId` is resolved from the policy decision's `targetApp`, else `parsedPayload.app` / `parsedPayload.targetApp`.
- `availableTargets` is derived from the `app.id` of each `intentRegistry` entry for the intent.
- If the policy engine has no `handleRouteIntent` function, the decision is `null` and routing proceeds on target-app matching alone.
- When a specific `targetAppId` is requested and no running window matches, `selectTargetServiceEntry` checks `lighterEntries` (the lighter launchable registry for that intent); if the target is launchable it logs "not running yet but is launchable via lighter" and returns `null` instead of falling back to `registryEntries[0]`.
- `evaluateRoutePolicy` passes `ctx.lighterRegistry?.[intent] || []` as those entries; a `null` result (launchable-but-not-running) falls through to `queueAndLaunchService`, so the lighter launcher starts the app instead of misrouting the frame to an arbitrary already-running service.
