package org.xintent.flammenwerfer.config

import android.content.Context
import java.util.concurrent.ConcurrentHashMap

object BridgeRegistry {
    private val appToBridgeId = ConcurrentHashMap<String, String>()

    fun clearCatalogMappings() {
        appToBridgeId.clear()
    }

    fun recordAppOwner(appId: String, bridgeId: String) {
        val cleanApp = appId.trim()
        val cleanBridge = bridgeId.trim()
        if (cleanApp.isNotBlank() && cleanBridge.isNotBlank()) {
            appToBridgeId[cleanApp] = cleanBridge
        }
    }

    fun replaceCatalogMappingsForBridge(bridgeId: String, appIds: Collection<String>) {
        val cleanBridge = bridgeId.trim()
        if (cleanBridge.isBlank()) return
        appToBridgeId.entries.removeIf { it.value == cleanBridge }
        for (appId in appIds) {
            recordAppOwner(appId, cleanBridge)
        }
    }

    fun getRecordedBridgeIdForApp(appId: String): String? = appToBridgeId[appId.trim()]

    fun findByNameOrId(bridges: List<BridgeConfig>, nameOrId: String?): BridgeConfig? {
        val needle = nameOrId?.trim().orEmpty()
        if (needle.isBlank()) return null
        return bridges.firstOrNull { it.active && (it.name.equals(needle, ignoreCase = true) || it.id.equals(needle, ignoreCase = true)) }
            ?: bridges.firstOrNull { it.name.equals(needle, ignoreCase = true) || it.id.equals(needle, ignoreCase = true) }
    }

    fun findByUrl(bridges: List<BridgeConfig>, url: String?): BridgeConfig? {
        val clean = url?.trim()?.removeSuffix("/").orEmpty()
        if (clean.isBlank()) return null
        return bridges.firstOrNull { it.normalizedUrl.equals(clean, ignoreCase = true) }
    }

    fun resolveTargetBridge(
        bridges: List<BridgeConfig>,
        targetApp: String?,
        routingMode: String? = null,
        fallbackBridge: BridgeConfig? = null,
    ): BridgeConfig {
        val activeBridges = bridges.filter { it.active && it.normalizedUrl.isNotBlank() }
        val pool = activeBridges.ifEmpty { bridges.filter { it.normalizedUrl.isNotBlank() } }

        val routingTarget = routingMode?.let { XIntentPreferences.extractRemoteTarget(it) }
        if (!routingTarget.isNullOrBlank()) {
            findByNameOrId(pool, routingTarget)?.let { return it }
        }

        val cleanApp = targetApp?.trim().orEmpty()
        if (cleanApp.isNotBlank()) {
            findByNameOrId(pool, cleanApp)?.let { return it }

            if (cleanApp.contains(':')) {
                val hostPrefix = cleanApp.substringBefore(':').trim()
                findByNameOrId(pool, hostPrefix)?.let { return it }
            }

            val mappedBridgeId = appToBridgeId[cleanApp]
            if (!mappedBridgeId.isNullOrBlank()) {
                findByNameOrId(pool, mappedBridgeId)?.let { return it }
            }
        }

        if (fallbackBridge != null && fallbackBridge.normalizedUrl.isNotBlank()) {
            return fallbackBridge
        }

        return pool.firstOrNull() ?: BridgeConfig(
            id = XIntentPreferences.DEFAULT_REMOTE_DEVICE,
            name = XIntentPreferences.DEFAULT_REMOTE_DEVICE,
            url = XIntentPreferences.DEFAULT_SERVER_URL,
            active = true,
        )
    }

    fun resolveTargetBridge(
        context: Context,
        targetApp: String?,
        routingMode: String? = null,
        fallbackBridge: BridgeConfig? = null,
    ): BridgeConfig = resolveTargetBridge(
        bridges = XIntentPreferences.getBridges(context),
        targetApp = targetApp,
        routingMode = routingMode,
        fallbackBridge = fallbackBridge,
    )

    fun resolveBridgeByIdOrUrl(context: Context, bridgeId: String?, bridgeUrl: String?): BridgeConfig {
        val bridges = XIntentPreferences.getBridges(context)
        findByNameOrId(bridges, bridgeId)?.let { return it }
        findByUrl(bridges, bridgeUrl)?.let { return it }
        if (!bridgeUrl.isNullOrBlank()) {
            val cleanUrl = bridgeUrl.trim().removeSuffix("/")
            val label = bridgeId?.trim().takeUnless { it.isNullOrBlank() } ?: cleanUrl
            return BridgeConfig(id = label, name = label, url = cleanUrl, active = true)
        }
        return XIntentPreferences.getPrimaryBridge(context)
    }
}
