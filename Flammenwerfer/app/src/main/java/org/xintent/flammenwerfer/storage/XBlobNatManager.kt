package org.xintent.flammenwerfer.storage

import org.json.JSONObject
import org.xintent.flammenwerfer.config.BridgeConfig
import org.xintent.flammenwerfer.protocol.XIntentProtocolParser
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

data class NatBlobEntry(
    val virtualId: Long,
    val originBridgeId: String,
    val originBridgeName: String,
    val originBridgeUrl: String,
    val originBlobId: Long,
    val name: String? = null,
    val mimeType: String? = null,
    val sizeBytes: Long? = null,
    val replicas: ConcurrentHashMap<String, Long> = ConcurrentHashMap(),
)

object XBlobNatManager {
    const val VIRTUAL_BLOB_ID_BASE = 0x10000001L

    private val nextVirtualId = AtomicLong(VIRTUAL_BLOB_ID_BASE)
    private val byVirtualId = ConcurrentHashMap<Long, NatBlobEntry>()
    private val originKeyToVirtualId = ConcurrentHashMap<String, Long>()

    @Volatile
    var directPullHandler: suspend (
        targetBaseUrl: String,
        sourceHost: String,
        sourceBridgeUrl: String,
        sourceBlobIdHex: String,
        name: String?,
        type: String?,
        size: Long?,
    ) -> XIntentBlobClient.DirectPullResult = { targetUrl, sourceHost, sourceUrl, sourceHex, name, type, size ->
        XIntentBlobClient.requestDirectPull(
            targetBaseUrl = targetUrl,
            sourceHost = sourceHost,
            sourceBridgeUrl = sourceUrl,
            sourceBlobIdHex = sourceHex,
            name = name,
            type = type,
            size = size,
        )
    }

    @Volatile
    var pipeHandler: suspend (
        sourceBaseUrl: String,
        sourceBlobId: Long,
        targetBaseUrl: String,
        originHost: String,
        fallbackName: String,
        fallbackMimeType: String,
    ) -> String? = { sourceUrl, sourceId, targetUrl, originHost, name, mime ->
        XIntentBlobClient.pipeXBlob(
            sourceBaseUrl = sourceUrl,
            sourceBlobId = sourceId,
            targetBaseUrl = targetUrl,
            originHost = originHost,
            fallbackName = name,
            fallbackMimeType = mime,
        )
    }

    fun resetForTesting() {
        byVirtualId.clear()
        originKeyToVirtualId.clear()
        nextVirtualId.set(VIRTUAL_BLOB_ID_BASE)
        directPullHandler = { targetUrl, sourceHost, sourceUrl, sourceHex, name, type, size ->
            XIntentBlobClient.requestDirectPull(
                targetBaseUrl = targetUrl,
                sourceHost = sourceHost,
                sourceBridgeUrl = sourceUrl,
                sourceBlobIdHex = sourceHex,
                name = name,
                type = type,
                size = size,
            )
        }
        pipeHandler = { sourceUrl, sourceId, targetUrl, originHost, name, mime ->
            XIntentBlobClient.pipeXBlob(
                sourceBaseUrl = sourceUrl,
                sourceBlobId = sourceId,
                targetBaseUrl = targetUrl,
                originHost = originHost,
                fallbackName = name,
                fallbackMimeType = mime,
            )
        }
    }

    private fun originKey(bridgeId: String, remoteBlobId: Long): String = "$bridgeId:$remoteBlobId"

    fun registerRemoteBlob(
        bridge: BridgeConfig,
        remoteBlobId: Long,
        name: String? = null,
        mimeType: String? = null,
        sizeBytes: Long? = null,
    ): NatBlobEntry {
        val key = originKey(bridge.id, remoteBlobId)
        val existingVirtualId = originKeyToVirtualId[key]
        if (existingVirtualId != null) {
            byVirtualId[existingVirtualId]?.let { return it }
        }
        val virtualId = nextVirtualId.getAndIncrement()
        val entry = NatBlobEntry(
            virtualId = virtualId,
            originBridgeId = bridge.id,
            originBridgeName = bridge.name,
            originBridgeUrl = bridge.normalizedUrl,
            originBlobId = remoteBlobId,
            name = name,
            mimeType = mimeType,
            sizeBytes = sizeBytes,
        )
        byVirtualId[virtualId] = entry
        originKeyToVirtualId[key] = virtualId
        return entry
    }

    fun getEntry(virtualId: Long): NatBlobEntry? = byVirtualId[virtualId]

    fun resolveEntry(
        blobId: Long,
        fallbackOriginBridge: BridgeConfig? = null,
        name: String? = null,
        mimeType: String? = null,
        sizeBytes: Long? = null,
    ): NatBlobEntry? {
        byVirtualId[blobId]?.let { return it }
        if (fallbackOriginBridge != null && blobId > 0L) {
            return registerRemoteBlob(fallbackOriginBridge, blobId, name, mimeType, sizeBytes)
        }
        return null
    }

    suspend fun materializeForBridge(
        blobId: Long,
        sourceBridge: BridgeConfig,
        targetBridge: BridgeConfig,
        fallbackName: String = "blob.bin",
        fallbackMimeType: String = "application/octet-stream",
        forceFreshReplica: Boolean = false,
    ): Long? {
        if (blobId <= 0L) return null
        val entry = resolveEntry(blobId, sourceBridge, fallbackName, fallbackMimeType) ?: return null

        if (entry.originBridgeId == targetBridge.id ||
            entry.originBridgeUrl.equals(targetBridge.normalizedUrl, ignoreCase = true)
        ) {
            return entry.originBlobId
        }

        if (!forceFreshReplica) {
            entry.replicas[targetBridge.id]?.let { return it }
        }

        val originHex = XIntentProtocolParser.formatBlobIdHex(entry.originBlobId)
        val pullResult = directPullHandler(
            targetBridge.normalizedUrl,
            entry.originBridgeName,
            entry.originBridgeUrl,
            originHex,
            entry.name ?: fallbackName,
            entry.mimeType ?: fallbackMimeType,
            entry.sizeBytes,
        )

        val pulledId = pullResult.blobIdHex?.let { XIntentProtocolParser.parseBlobId(it) }
        if (pulledId != null && pulledId > 0L) {
            entry.replicas[targetBridge.id] = pulledId
            return pulledId
        }

        if (!pullResult.fallbackRecommended) {
            return null
        }

        val pipedHex = pipeHandler(
            entry.originBridgeUrl,
            entry.originBlobId,
            targetBridge.normalizedUrl,
            entry.originBridgeName,
            entry.name ?: fallbackName,
            entry.mimeType ?: fallbackMimeType,
        )
        val pipedId = pipedHex?.let { XIntentProtocolParser.parseBlobId(it) }
        if (pipedId != null && pipedId > 0L) {
            entry.replicas[targetBridge.id] = pipedId
            return pipedId
        }
        return null
    }

    suspend fun natIntentPayloadBlobs(
        payload: JSONObject,
        sourceBridge: BridgeConfig,
        targetBridge: BridgeConfig,
    ): JSONObject {
        if (sourceBridge.id == targetBridge.id ||
            sourceBridge.normalizedUrl.equals(targetBridge.normalizedUrl, ignoreCase = true)
        ) {
            return payload
        }

        val copy = JSONObject(payload.toString())
        val fallbackName = copy.optString("name", copy.optString("filename", "blob.bin")).ifBlank { "blob.bin" }
        val fallbackMime = copy.optString("type", copy.optString("mimeType", "application/octet-stream"))
            .ifBlank { "application/octet-stream" }

        val scalarBlobKeys = listOf("dataBlob", "data_blob", "blobId", "stateBlob")
        for (key in scalarBlobKeys) {
            if (!copy.has(key) || copy.isNull(key)) continue
            val parsedId = XIntentProtocolParser.parseBlobId(copy.opt(key)) ?: continue
            val farId = materializeForBridge(parsedId, sourceBridge, targetBridge, fallbackName, fallbackMime)
                ?: continue
            copy.put(key, XIntentProtocolParser.formatBlobIdHex(farId))
        }

        if (copy.has("blob") && !copy.isNull("blob")) {
            val rawBlob = copy.opt("blob")
            if (rawBlob is JSONObject) {
                for (nestedKey in listOf("id", "blobId", "dataBlob")) {
                    if (!rawBlob.has(nestedKey) || rawBlob.isNull(nestedKey)) continue
                    val parsedId = XIntentProtocolParser.parseBlobId(rawBlob.opt(nestedKey)) ?: continue
                    val farId = materializeForBridge(parsedId, sourceBridge, targetBridge, fallbackName, fallbackMime)
                        ?: continue
                    rawBlob.put(nestedKey, XIntentProtocolParser.formatBlobIdHex(farId))
                }
            } else {
                val parsedId = XIntentProtocolParser.parseBlobId(rawBlob)
                if (parsedId != null) {
                    val farId = materializeForBridge(parsedId, sourceBridge, targetBridge, fallbackName, fallbackMime)
                    if (farId != null) {
                        copy.put("blob", XIntentProtocolParser.formatBlobIdHex(farId))
                    }
                }
            }
        }
        return copy
    }

    fun removeEntry(virtualId: Long): NatBlobEntry? {
        val removed = byVirtualId.remove(virtualId) ?: return null
        originKeyToVirtualId.remove(originKey(removed.originBridgeId, removed.originBlobId))
        return removed
    }
}
