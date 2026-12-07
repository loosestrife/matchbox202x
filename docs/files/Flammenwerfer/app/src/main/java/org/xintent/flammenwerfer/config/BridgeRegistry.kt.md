# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/BridgeRegistry.kt

## Purpose
Static resolver for the multi-bridge feature: given a target app (e.g. `cool-ebooks`, `user-laptop:cool-ebooks`), a routing mode (e.g. `remote:user-laptop`), or an explicit bridge id/URL, it decides which `BridgeConfig` (which bridge connection) an intent should be dispatched to, plus an in-memory catalog of "which bridge owns which app id" recorded when the app catalogs of all connected bridges are merged.

## Role in the architecture
Flammenwerfer can now be connected to multiple bridges at once (e.g. `user-desktop` and `user-laptop`), and each app in a picker may live on a different bus. `XIntentCatalogParser.mergeTagsResponses` merges the per-bridge `/api/tags` catalogs and, on collision, disambiguates app ids with a `bridge.name:appId` prefix; while doing so it calls `replaceCatalogMappingsForBridge` so the raw and prefixed app ids both map back to the owning bridge id. Every outbound intent path that might land on a non-origin bus then resolves its destination through this object: `XIntentDispatcher.dispatchCrossBridgeIntent` (cards forwarding intents to other bridges, `fallbackBridge = originBridge`), `XIntentJSBridge.shouldRouteCrossBridge` (deciding whether a card's intent crosses buses), `CardsActivity` (resolving the bridge a card was launched from via `resolveBridgeByIdOrUrl`), and the dispatcher's send helpers (`fs.SendTo`/`fs.PickFile`, audio, TTS) which pass the relevant `remote:<name>` routing mode. The result is a single `BridgeConfig` whose `normalizedUrl` becomes the intent's HTTP target and whose id/name feed the XBLOB NAT table.

## Key exports / public API
- `object BridgeRegistry` (package `org.xintent.flammenwerfer.config`)
  - `fun clearCatalogMappings()`: clears the app→bridge ownership map (test hook; also used to reset between catalog refreshes).
  - `fun recordAppOwner(appId: String, bridgeId: String)`: records one app→bridge ownership (trimmed; blank values ignored).
  - `fun replaceCatalogMappingsForBridge(bridgeId: String, appIds: Collection<String>)`: atomically re-points the bridge's ownership — removes every entry currently mapped to this bridge, then re-records each `appIds` entry. Called once per bridge by `mergeTagsResponses` so stale apps drop off as catalogs change.
  - `fun getRecordedBridgeIdForApp(appId: String): String?`: raw ownership lookup (returns the bridge *id*, not a `BridgeConfig`).
  - `fun findByNameOrId(bridges: List<BridgeConfig>, nameOrId: String?): BridgeConfig?`: case-insensitive match of `name` or `id`; active bridges are preferred, inactive ones only as a last resort.
  - `fun findByUrl(bridges: List<BridgeConfig>, url: String?): BridgeConfig?`: case-insensitive match on `normalizedUrl` (trailing `/` trimmed).
  - `fun resolveTargetBridge(bridges, targetApp, routingMode = null, fallbackBridge = null): BridgeConfig` — never null; resolution order:
    1. Pool = active bridges with a non-blank URL (or, if none active, any bridge with a non-blank URL).
    2. `routingMode` of the form `remote:<name>` (via `XIntentPreferences.extractRemoteTarget`) → bridge by name/id.
    3. `targetApp` by name/id.
    4. `targetApp` `host:app` prefix (text before `:`) by name/id.
    5. Catalog ownership: recorded bridge id for `targetApp`, then by name/id.
    6. `fallbackBridge` if it has a non-blank URL.
    7. First pool bridge, else a synthesized default `BridgeConfig(DEFAULT_REMOTE_DEVICE, DEFAULT_REMOTE_DEVICE, DEFAULT_SERVER_URL, active = true)`.
  - `fun resolveTargetBridge(context: Context, targetApp, routingMode = null, fallbackBridge = null): BridgeConfig`: same, loading bridges from `XIntentPreferences.getBridges(context)`.
  - `fun resolveBridgeByIdOrUrl(context: Context, bridgeId: String?, bridgeUrl: String?): BridgeConfig`: bridge by name/id, then by URL; if only a URL was given it synthesizes a `BridgeConfig` (id/name = bridge id or URL); last resort is `XIntentPreferences.getPrimaryBridge(context)`.

## Behavior
- The ownership map is process-lifetime in-memory state (not persisted to SharedPreferences); it is rebuilt every time catalogs are re-fetched/merged, so a bridge that no longer advertises an app loses the mapping via `replaceCatalogMappingsForBridge`.
- `resolveTargetBridge` always returns a non-null `BridgeConfig`; the synthesized default only appears when no configured bridge has a usable URL, keeping callers free of null checks.
- Matching is deliberately permissive: ids and names are compared case-insensitively, URLs ignore trailing slashes, and `host:app` targets resolve by the host part alone.

## Dependencies
### Imports
- `android.content.Context`, `java.util.concurrent.ConcurrentHashMap`; same-package (no import): `BridgeConfig`, `XIntentPreferences` (`extractRemoteTarget`, `DEFAULT_REMOTE_DEVICE`, `DEFAULT_SERVER_URL`, `getBridges`, `getPrimaryBridge`).

### Used by
- `XIntentCatalogParser.mergeTagsResponses` → `replaceCatalogMappingsForBridge` (ownership recording during catalog merge).
- `XIntentDispatcher` → `resolveTargetBridge(context, ...)` in `dispatchCrossBridgeIntent` (with `fallbackBridge = originBridge`), `sendSendToIntent`/`fs.PickFile` paths, audio/TTS/fs send paths (with `getAudioRoutingMode` / `getTtsRoutingMode` / `getFsRoutingMode`), and peer-host lookups.
- `XIntentJSBridge.shouldRouteCrossBridge` → `resolveTargetBridge(ctx, targetApp, fallbackBridge = origin)` (cross-bridge decision exposed to cards).
- `CardsActivity` → `resolveBridgeByIdOrUrl(applicationContext, EXTRA_BRIDGE_ID, EXTRA_BRIDGE_URL)` (which bridge owns the launched card).
- `MultiBridgeAndNatTest` (host-side coverage of all resolution rules).

## Notes
- Active bridges are strictly preferred: an inactive bridge only wins when no active bridge matches (and the pool-fallback may return an inactive bridge if *no* bridge is active).
- `getRecordedBridgeIdForApp` returns the raw bridge id string — callers that need a `BridgeConfig` run it through `findByNameOrId` (as `resolveTargetBridge` step 5 does), not a direct map read.
- No locking beyond `ConcurrentHashMap`; resolution is read-mostly and cheap enough to run per-intent.
