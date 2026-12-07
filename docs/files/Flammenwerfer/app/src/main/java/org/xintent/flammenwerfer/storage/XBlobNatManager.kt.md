# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XBlobNatManager.kt

## Purpose
The Flammenwerfer-side XBLOB NAT table (the "Bridge NAT & Virtual Blob IDs" protocol from `polyfills.md`): assigns opaque virtual blob ids to remote XBlobs, tracks a per-target-bridge replica id for each origin blob, and rewrites the blob fields of intent payloads that cross from one bridge to another — trying the direct-pull fast path first and falling back to hairpin streaming push.

## Role in the architecture
A card or intent on bus A (say `user-laptop`) that references an XBLOB by plain 32-bit id cannot be dispatched to bus B (say `user-desktop`) as-is: the far `xbus-daemon` does not know that id. When `XIntentDispatcher.dispatchCrossBridgeIntent` is about to forward a payload, it calls `natIntentPayloadBlobs(payload, originBridge, targetBridge)`; every blob id in the payload's blob fields is then "materialized" onto the target bus and replaced with the far-local id, so the intent's blob field carries only a plain 32-bit id valid on the far bus — host-qualified ids and virtual ids never leak into cards or XBLOB V0 frames. Materialization mirrors the bridge-to-bridge transfer protocols in `polyfills.md`: (1) direct pull — `POST <target>/xblob/pull` with the origin descriptor (`{sourceHost, sourceBridgeUrl, sourceBlobId, type, name, size}`) so the far bridge/far `cool-blob-host` pulls straight from the origin when it can reach it; (2) hairpin push fallback — on 501/502 (or 404/405/503/504, or any network error) the near side streams `GET <origin>/xblob/<id>` → `PUT <target>/xblob` with provenance headers (`X-Origin-Host`, `X-Origin-Blob-Id`, `X-Origin-Bridge-Url`). The resulting far-local id is cached in the entry's `replicas` map keyed by target bridge id, so a second intent referencing the same origin blob reuses the replica with no further transfer.

## Key exports / public API
- `data class NatBlobEntry(virtualId: Long, originBridgeId: String, originBridgeName: String, originBridgeUrl: String, originBlobId: Long, name: String? = null, mimeType: String? = null, sizeBytes: Long? = null, replicas: ConcurrentHashMap<String, Long> = ConcurrentHashMap())` — one NAT row: a virtual id ↔ origin descriptor, plus `replicas[targetBridgeId] = farLocalBlobId`.
- `object XBlobNatManager` (package `org.xintent.flammenwerfer.storage`)
  - `const val VIRTUAL_BLOB_ID_BASE = 0x10000001L` — virtual ids start just *above* the 32-bit unsigned range, so they can never collide with a real bus-local 32-bit blob id.
  - `@Volatile var directPullHandler: suspend (targetBaseUrl, sourceHost, sourceBridgeUrl, sourceBlobIdHex, name, type, size) -> XIntentBlobClient.DirectPullResult` — default is `XIntentBlobClient.requestDirectPull`; injectable for tests/fakes.
  - `@Volatile var pipeHandler: suspend (sourceBaseUrl, sourceBlobId, targetBaseUrl, originHost, fallbackName, fallbackMimeType) -> String?` — default is `XIntentBlobClient.pipeXBlob`; injectable.
  - `fun resetForTesting()`: clears both maps, resets the id counter to `VIRTUAL_BLOB_ID_BASE`, and restores the default handlers.
  - `fun registerRemoteBlob(bridge: BridgeConfig, remoteBlobId: Long, name = null, mimeType = null, sizeBytes = null): NatBlobEntry` — idempotent on the `"<bridgeId>:<remoteBlobId>"` origin key: returns the existing entry, otherwise allocates the next virtual id and records it.
  - `fun getEntry(virtualId: Long): NatBlobEntry?`
  - `fun resolveEntry(blobId: Long, fallbackOriginBridge: BridgeConfig? = null, name = null, mimeType = null, sizeBytes = null): NatBlobEntry?` — known virtual id → its entry; unknown positive id with a `fallbackOriginBridge` → auto-registers a new entry against that origin; else `null`.
  - `suspend fun materializeForBridge(blobId: Long, sourceBridge: BridgeConfig, targetBridge: BridgeConfig, fallbackName = "blob.bin", fallbackMimeType = "application/octet-stream", forceFreshReplica: Boolean = false): Long?` — the core NAT op:
    - `blobId <= 0` → `null`; resolves (auto-registering) the entry.
    - Origin already the target (by id **or** normalized URL) → returns the origin blob id unchanged (no transfer).
    - Cached `replicas[targetBridge.id]` → returned, unless `forceFreshReplica`.
    - Otherwise direct pull via `directPullHandler`; a parseable positive `blobIdHex` is recorded in `replicas` and returned.
    - Else, only if `DirectPullResult.fallbackRecommended`, hairpin via `pipeHandler`; the returned hex id is recorded and returned.
    - `null` when no transfer produced a usable far id.
  - `suspend fun natIntentPayloadBlobs(payload: JSONObject, sourceBridge: BridgeConfig, targetBridge: BridgeConfig): JSONObject` — returns the payload unchanged when source and target are the same bridge (id or URL). Otherwise deep-copies the JSON and rewrites:
    - scalar blob fields `dataBlob`, `data_blob`, `blobId`, `stateBlob` (each parsed with `XIntentProtocolParser.parseBlobId`, replaced with `formatBlobIdHex(farId)`);
    - the `blob` field: if a `JSONObject`, rewrites nested `id` / `blobId` / `dataBlob`; if scalar, rewrites the field itself.
    - Fallback name/MIME for the transfer come from the payload's `name`/`filename` and `type`/`mimeType` fields. The input `JSONObject` is never mutated.
  - `fun removeEntry(virtualId: Long): NatBlobEntry?` — removes the entry and its origin-key index.

## Behavior
- **Virtual ids vs. bus-local ids:** the table's job is exactly the polyfill contract — cards and X11 messages keep carrying plain 32-bit blob ids in blob fields; this object is what makes a near-bus id mean something on a far bus. The same physical blob registered on two bridges gets two *different* virtual ids (one per origin), as asserted by `MultiBridgeAndNatTest`.
- **Pull-then-hairpin ordering:** direct pull is always attempted first (retrofit fast path); hairpin push only runs when the pull result says `fallbackRecommended` (501/502-class responses, or the HTTP client's network-error mapping). A pull that returns neither a blob id nor a fallback flag (e.g. a 4xx the client does not treat as retryable-by-push) aborts with `null` rather than double-transferring.
- **Replica caching:** `replicas` is keyed by target `BridgeConfig.id`; once a far-local id exists for a (origin, target) pair, later intents reuse it, so one blob crosses the bridge at most once per target unless `forceFreshReplica` is passed.
- **Thread safety:** `ConcurrentHashMap` for both maps plus an `AtomicLong` id counter; the two transfer handlers are `@Volatile` so tests can swap fakes from the test thread.
- **Lifecycle:** entries live for the process lifetime; nothing in this file wires `XBlobDestructor`-driven cleanup (far-bus refcounting/unlinking is the far bridge's job per `polyfills.md`), so `removeEntry` / `resetForTesting` are the only removal paths.

## Dependencies
### Imports
- `org.json.JSONObject`, `java.util.concurrent.ConcurrentHashMap`, `java.util.concurrent.atomic.AtomicLong`; `config.BridgeConfig`; `protocol.XIntentProtocolParser` (`parseBlobId`, `formatBlobIdHex`); same-package (no import): `XIntentBlobClient` (`DirectPullResult`, `requestDirectPull`, `pipeXBlob`).

### Used by
- `XIntentDispatcher.dispatchCrossBridgeIntent` → `natIntentPayloadBlobs(rawPayload, originBridge, targetBridge)` (the single production call site; the natted payload's `dataBlob`/`blobId` is also read back to set the `X-Attached-Blob-Id` header).
- `MultiBridgeAndNatTest` (virtual-id allocation, 501-pull→pipe fallback, replica caching, direct-pull fast path).

## Notes
- Origin equality is checked by bridge id *or* normalized URL, but `replicas` are keyed by id only — two distinct `BridgeConfig`s pointing at the same URL share an origin but do not share replica entries.
- `resolveEntry` auto-registration means an intent payload can reference a blob the app never explicitly registered; the first sight of it (with the origin bridge known) creates the NAT row.
- `removeEntry` drops the entry wholesale; it does not reverse-map `replicas` (far-local ids simply stop being served by the table).
