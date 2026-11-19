# xbus-daemon/xintent-policy.js

## Purpose
The routing-policy evaluator: consults the XSecure policy engine to accept/reject an intent, selects the concrete target service window (supporting `host:app` qualified app IDs), and — when no service is registered — queues the intent and launches a lighter service.

## Role in the architecture
Sits between raw XINTENT frames and dispatch. It is the bridge from xbus-daemon into `../cool-intent-router` (the policy/XSecure engine) and into the lighter/service-launch path. The router (`xintent-router.js`) calls `evaluateRoutePolicy` for every intent that isn't already riding an open channel.

## Key exports / API
- `evaluateRoutePolicy(ctx)` → one of:
  - `{ status: 'rejected', decision }` — policy engine returned `drop`/`401`/`404`.
  - `{ status: 'matched', selectedEntry, targetAppId }` — a service window was chosen.
  - `{ status: 'launching' }` — no service mapped; frame queued and a lighter launch was triggered.
- Internal helpers:
  - `queryPolicyEngineDecision(...)` — calls `policyEngine.handleRouteIntent({ requestId: payloadBlob, senderApp, requestedIntent, payload, availableTargets })`.
  - `isRejectedDecision(decision)` — `drop`/`401`/`404`.
  - `parseHostQualifiedAppId(targetAppId)` — splits `host:pkg` into `{ targetHost, targetPkg }`.
  - `matchesAppIdOrPkg(appObj, targetAppId, targetPkg)`.
  - `selectTargetServiceEntry(registryEntries, windowRegistry, intent, targetAppId)` — prefers `intentRegistry` matches (app id/name, host-qualified), falls back to `windowRegistry`, else the first entry.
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
