package org.xintent.flammenwerfer.config

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class BridgeConfig(
    val id: String,
    val name: String,
    val url: String,
    val active: Boolean = true,
) {
    val normalizedUrl: String
        get() = url.trim().removeSuffix("/")
}

object XIntentPreferences {
    private const val PREFS_NAME = "xintent_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_BRIDGES_JSON = "bridges_json"
    private const val KEY_HOSTNAME = "hostname"
    private const val KEY_UDP_PORT = "udp_wake_port"
    private const val KEY_LOCAL_FS = "use_local_fs"
    private const val KEY_LOCAL_CLIPBOARD = "use_local_clipboard"
    private const val KEY_LOCAL_TTS = "use_local_tts"
    private const val KEY_LOCAL_AUDIO = "use_local_audio"
    private const val KEY_DEFAULT_REMOTE_DEVICE = "default_remote_device"
    private const val KEY_AUDIO_ROUTING_MODE = "audio_routing_mode"
    private const val KEY_TTS_ROUTING_MODE = "tts_routing_mode"
    private const val KEY_CLIPBOARD_ROUTING_MODE = "clipboard_routing_mode"
    private const val KEY_FS_ROUTING_MODE = "fs_routing_mode"
    private const val KEY_TTS_TARGET_APP = "tts_target_app"

    const val DEFAULT_SERVER_URL = "http://10.0.2.2:12345"
    const val DEFAULT_HOSTNAME = "user-phone"
    const val DEFAULT_UDP_PORT = 12346
    const val DEFAULT_REMOTE_DEVICE = "user-desktop"
    const val REMOTE_MODE_PREFIX = "remote:"

    fun remoteModeFor(connectionName: String): String = "$REMOTE_MODE_PREFIX${connectionName.trim()}"

    fun extractRemoteTarget(mode: String): String? =
        if (mode.startsWith(REMOTE_MODE_PREFIX)) {
            mode.removePrefix(REMOTE_MODE_PREFIX).trim().takeIf { it.isNotBlank() }
        } else {
            null
        }

    fun isRemoteRoutingMode(mode: String): Boolean =
        mode.startsWith(REMOTE_MODE_PREFIX) || mode.contains("Remote", ignoreCase = true)

    fun serializeBridges(bridges: List<BridgeConfig>): String {
        val arr = JSONArray()
        for (bridge in bridges) {
            arr.put(
                JSONObject().apply {
                    put("id", bridge.id)
                    put("name", bridge.name)
                    put("url", bridge.normalizedUrl)
                    put("active", bridge.active)
                }
            )
        }
        return arr.toString()
    }

    fun parseBridgesJson(rawJson: String?): List<BridgeConfig> {
        if (rawJson.isNullOrBlank()) return emptyList()
        return try {
            val arr = JSONArray(rawJson)
            val result = mutableListOf<BridgeConfig>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val name = obj.optString("name", "").trim()
                val url = obj.optString("url", "").trim().removeSuffix("/")
                if (name.isBlank() && url.isBlank()) continue
                val id = obj.optString("id", "").trim().ifBlank {
                    name.ifBlank { "bridge-$i" }
                }
                result.add(
                    BridgeConfig(
                        id = id,
                        name = name.ifBlank { id },
                        url = url,
                        active = obj.optBoolean("active", true),
                    )
                )
            }
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun getString(context: Context, key: String, default: String): String =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(key, default).orEmpty().ifBlank { default }

    private fun setString(context: Context, key: String, value: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putString(key, value.trim()).apply()
    }

    private fun getBoolean(context: Context, key: String, default: Boolean): Boolean =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getBoolean(key, default)

    private fun setBoolean(context: Context, key: String, value: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putBoolean(key, value).apply()
    }

    private fun getRoutingMode(
        context: Context,
        modeKey: String,
        legacyBoolKey: String,
        legacyDefault: Boolean,
        localModeName: String,
    ): String {
        val fallback = if (getBoolean(context, legacyBoolKey, legacyDefault)) localModeName else "normal"
        return getString(context, modeKey, fallback)
    }

    fun getBridges(context: Context): List<BridgeConfig> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_BRIDGES_JSON, null)
        if (raw != null) {
            return parseBridgesJson(raw)
        }
        val legacyUrl = getString(context, KEY_SERVER_URL, DEFAULT_SERVER_URL).removeSuffix("/")
        val legacyName = getString(context, KEY_DEFAULT_REMOTE_DEVICE, DEFAULT_REMOTE_DEVICE)
        return listOf(
            BridgeConfig(
                id = legacyName,
                name = legacyName,
                url = legacyUrl,
                active = true,
            )
        )
    }

    fun setBridges(context: Context, bridges: List<BridgeConfig>) {
        val cleaned = bridges.mapIndexed { idx, b ->
            val trimmedName = b.name.trim().ifBlank { "bridge-${idx + 1}" }
            val trimmedId = b.id.trim().ifBlank { trimmedName }
            b.copy(
                id = trimmedId,
                name = trimmedName,
                url = b.normalizedUrl,
            )
        }
        val primary = cleaned.firstOrNull { it.active && it.url.isNotBlank() }
            ?: cleaned.firstOrNull { it.url.isNotBlank() }
        val editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString(KEY_BRIDGES_JSON, serializeBridges(cleaned))
        if (primary != null) {
            editor.putString(KEY_SERVER_URL, primary.normalizedUrl)
            editor.putString(KEY_DEFAULT_REMOTE_DEVICE, primary.name)
        }
        editor.apply()
    }

    fun getActiveBridges(context: Context): List<BridgeConfig> =
        getBridges(context).filter { it.active && it.normalizedUrl.isNotBlank() }

    fun getPrimaryBridge(context: Context): BridgeConfig =
        getActiveBridges(context).firstOrNull()
            ?: getBridges(context).firstOrNull { it.normalizedUrl.isNotBlank() }
            ?: BridgeConfig(
                id = DEFAULT_REMOTE_DEVICE,
                name = DEFAULT_REMOTE_DEVICE,
                url = DEFAULT_SERVER_URL,
                active = true,
            )

    fun getServerUrl(context: Context): String =
        getPrimaryBridge(context).normalizedUrl.ifBlank { DEFAULT_SERVER_URL }

    fun setServerUrl(context: Context, url: String) {
        val cleanUrl = url.trim().removeSuffix("/")
        val current = getBridges(context).toMutableList()
        if (current.isEmpty()) {
            val defaultName = getDefaultRemoteDevice(context)
            current.add(BridgeConfig(id = defaultName, name = defaultName, url = cleanUrl, active = true))
        } else {
            val idx = current.indexOfFirst { it.active }.takeIf { it >= 0 } ?: 0
            current[idx] = current[idx].copy(url = cleanUrl)
        }
        setBridges(context, current)
    }

    fun getHostname(context: Context): String =
        getString(context, KEY_HOSTNAME, DEFAULT_HOSTNAME)

    fun setHostname(context: Context, hostname: String) =
        setString(context, KEY_HOSTNAME, hostname)

    fun getAdvertisedName(context: Context): String =
        "${getHostname(context)}:flammenwerfer"

    fun getManifest(context: Context): String {
        val hostname = getHostname(context)
        val advertisedName = getAdvertisedName(context)
        return """[computer]
host = "$hostname"

[app]
id = "$advertisedName"

[intents]
"ui.Copy" = true
"ui.Paste" = true
"ui.TextToSpeech" = true
"fs.PickFile" = true
"fs.SendTo" = true
"xhtml.LoadCard" = true
"xhtml.LiveMigrate" = true
"sys.LiveMigrate" = true

[XAudioSink]
name = "$advertisedName"
"""
    }

    fun getUdpPort(context: Context): Int =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getInt(KEY_UDP_PORT, DEFAULT_UDP_PORT)

    fun setUdpPort(context: Context, port: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putInt(KEY_UDP_PORT, port).apply()
    }

    fun getDefaultRemoteDevice(context: Context): String =
        getString(context, KEY_DEFAULT_REMOTE_DEVICE, DEFAULT_REMOTE_DEVICE)

    fun setDefaultRemoteDevice(context: Context, device: String) =
        setString(context, KEY_DEFAULT_REMOTE_DEVICE, device.ifBlank { DEFAULT_REMOTE_DEVICE })

    fun getAudioRoutingMode(context: Context): String =
        getRoutingMode(context, KEY_AUDIO_ROUTING_MODE, KEY_LOCAL_AUDIO, true, "doLocalAudioCapture")

    fun setAudioRoutingMode(context: Context, mode: String) =
        setString(context, KEY_AUDIO_ROUTING_MODE, mode)

    fun getTtsRoutingMode(context: Context): String =
        getRoutingMode(context, KEY_TTS_ROUTING_MODE, KEY_LOCAL_TTS, false, "doLocalTtsCapture")

    fun setTtsRoutingMode(context: Context, mode: String) =
        setString(context, KEY_TTS_ROUTING_MODE, mode)

    fun getClipboardRoutingMode(context: Context): String =
        getRoutingMode(context, KEY_CLIPBOARD_ROUTING_MODE, KEY_LOCAL_CLIPBOARD, false, "doLocalClipboardCapture")

    fun setClipboardRoutingMode(context: Context, mode: String) =
        setString(context, KEY_CLIPBOARD_ROUTING_MODE, mode)

    fun getFsRoutingMode(context: Context): String =
        getRoutingMode(context, KEY_FS_ROUTING_MODE, KEY_LOCAL_FS, false, "doLocalFsCapture")

    fun setFsRoutingMode(context: Context, mode: String) =
        setString(context, KEY_FS_ROUTING_MODE, mode)

    fun isLocalAudioEnabled(context: Context): Boolean =
        getAudioRoutingMode(context) == "doLocalAudioCapture"

    fun isLocalTtsEnabled(context: Context): Boolean =
        getTtsRoutingMode(context) == "doLocalTtsCapture"

    fun getTargetApp(context: Context, actionIndex: Int): String =
        getString(context, "target_app_action_$actionIndex", if (actionIndex == 2) "cool-bible" else "cool-clips")

    fun setTargetApp(context: Context, actionIndex: Int, appName: String) =
        setString(context, "target_app_action_$actionIndex", appName)

    fun getTtsTargetApp(context: Context): String =
        getString(context, KEY_TTS_TARGET_APP, "cool-tts")

    fun setTtsTargetApp(context: Context, appName: String) =
        setString(context, KEY_TTS_TARGET_APP, appName)
}
