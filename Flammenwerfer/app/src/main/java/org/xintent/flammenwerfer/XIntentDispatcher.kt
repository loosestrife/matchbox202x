package org.xintent.flammenwerfer

import android.content.Context
import android.util.Base64
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.WebSocket
import org.json.JSONObject
import org.xintent.flammenwerfer.config.BridgeConfig
import org.xintent.flammenwerfer.config.BridgeRegistry
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.core.XIntentLogManager
import org.xintent.flammenwerfer.net.XIntentTransport
import org.xintent.flammenwerfer.protocol.XIntentProtocolParser
import org.xintent.flammenwerfer.storage.XBlobNatManager
import org.xintent.flammenwerfer.storage.XIntentBlobClient
import java.io.BufferedReader
import java.io.InputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

object XIntentDispatcher {
    private const val TAG = "XIntentDispatcher"

    private data class HttpRawResponse(
        val code: Int,
        val rawBytes: ByteArray,
    ) {
        val isSuccess: Boolean get() = code in 200..299
        val text: String get() = try { String(rawBytes, Charsets.UTF_8) } catch (_: Exception) { "" }
    }

    private fun executeJsonPost(
        fullUrl: String,
        payload: JSONObject,
        connectTimeoutMs: Int = 10000,
        readTimeoutMs: Int = 15000,
        attachedBlobId: String? = null,
        extraHeaders: Map<String, String> = emptyMap(),
    ): HttpRawResponse {
        val connection = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("X-Forwarded-By", "flammenwerfer")
            if (attachedBlobId != null) {
                setRequestProperty("X-Attached-Blob-Id", attachedBlobId)
            }
            for ((k, v) in extraHeaders) {
                setRequestProperty(k, v)
            }
        }
        OutputStreamWriter(connection.outputStream, "UTF-8").use { writer ->
            writer.write(payload.toString())
            writer.flush()
        }
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val bytes = (stream ?: "".byteInputStream()).readBytes()
        return HttpRawResponse(code, bytes)
    }

    private fun executeStreamingJsonPost(
        fullUrl: String,
        payload: JSONObject,
        connectTimeoutMs: Int = 15000,
        readTimeoutMs: Int = 300000,
        attachedBlobId: String? = null,
        extraHeaders: Map<String, String> = emptyMap(),
        onEventJson: ((JSONObject, Map<String, String>) -> Unit)? = null,
    ): HttpRawResponse {
        val connection = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("X-Forwarded-By", "flammenwerfer")
            if (attachedBlobId != null) {
                setRequestProperty("X-Attached-Blob-Id", attachedBlobId)
            }
            for ((k, v) in extraHeaders) {
                setRequestProperty(k, v)
            }
        }
        OutputStreamWriter(connection.outputStream, "UTF-8").use { writer ->
            writer.write(payload.toString())
            writer.flush()
        }
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        if (stream == null) {
            return HttpRawResponse(code, ByteArray(0))
        }
        val fullTranscript = StringBuilder()
        var inHeaders = false
        val partHeaders = mutableMapOf<String, String>()
        val partBody = StringBuilder()

        fun flushPart() {
            val rawPart = partBody.toString().trim()
            if (rawPart.startsWith("{") && rawPart.endsWith("}")) {
                try {
                    val obj = JSONObject(rawPart)
                    onEventJson?.invoke(obj, partHeaders.toMap())
                } catch (_: Exception) {}
            }
            partHeaders.clear()
            partBody.clear()
        }

        BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
            while (true) {
                val line = reader.readLine() ?: break
                fullTranscript.append(line).append("\n")
                val trimmed = line.trim()
                if (trimmed.startsWith("--MatchboxFrameBoundary")) {
                    flushPart()
                    inHeaders = !trimmed.endsWith("--")
                    continue
                }
                if (inHeaders) {
                    if (trimmed.isEmpty()) {
                        inHeaders = false
                    } else if (trimmed.contains(":")) {
                        val idx = trimmed.indexOf(':')
                        val k = trimmed.substring(0, idx).trim()
                        val v = trimmed.substring(idx + 1).trim()
                        partHeaders[k] = v
                    }
                } else {
                    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
                        try {
                            val obj = JSONObject(trimmed)
                            onEventJson?.invoke(obj, partHeaders.toMap())
                            partBody.clear()
                            continue
                        } catch (_: Exception) {}
                    }
                    partBody.append(line).append("\n")
                }
            }
            flushPart()
        }
        return HttpRawResponse(code, fullTranscript.toString().toByteArray(Charsets.UTF_8))
    }

    fun handleWebSocketRawBytes(
        webSocket: WebSocket,
        rawBytes: ByteArray,
        context: Context,
        originBridge: BridgeConfig? = null,
    ) {
        XIntentTransport.resetWsIdleTimer(context) { XIntentTransport.disconnectWebSocket() }
        val (jsonList, _) = XIntentProtocolParser.parseMultipartRawBytes(rawBytes)
        for (json in jsonList) {
            dispatchIncomingWebSocketFrame(webSocket, json, context, originBridge)
        }
    }

    private fun dispatchIncomingWebSocketFrame(
        webSocket: WebSocket,
        json: JSONObject,
        context: Context,
        originBridge: BridgeConfig?,
    ) {
        val intentName = json.optString("intent", json.optString("event", ""))
        val txId = json.optInt("txId", 0)
        when (intentName) {
            "xaudio.PlaySoundBlob", "XAudioPlay", "xaudio.Play" ->
                if (XIntentPreferences.isLocalAudioEnabled(context)) handleWsAudioPlay(webSocket, json, txId)
            "xaudio.ControlStream", "XAudioControl" ->
                if (XIntentPreferences.isLocalAudioEnabled(context)) handleWsAudioControl(webSocket, json, txId)
            "ui.TextToSpeech" ->
                if (XIntentPreferences.isLocalTtsEnabled(context)) handleWsTts(webSocket, json, txId)
            "ui.Copy", "fs.SendTo" ->
                handleWsDataTransfer(webSocket, json, txId, intentName, context, originBridge)
            "sys.LiveMigrate", "xhtml.LiveMigrate", "xhtml.LoadCard" ->
                handleWsLiveMigrateOrLoadCard(webSocket, json, txId, intentName, context, originBridge)
            "sys.LiveMigrateComplete" ->
                XIntentLogManager.addLog("[sys.LiveMigrateComplete ✅] Completed incoming live migration for ${json.optString("newCardWin", "")}")
        }
    }

    private fun handleWsLiveMigrateOrLoadCard(
        webSocket: WebSocket,
        json: JSONObject,
        txId: Int,
        intentName: String,
        context: Context,
        originBridge: BridgeConfig?,
    ) {
        val cardApp = json.optString("cardApp", json.optString("appId", "cool-terminal")).ifBlank { "cool-terminal" }
        val cardId = json.optString("cardId", json.optString("card", "index")).ifBlank { "index" }
        val oldCardWin = json.optString("oldCardWin", json.optString("cardWin", ""))
        val stateBlob = json.optString("dataBlob", json.optString("stateBlob", "")).takeIf { it.isNotBlank() && it != "0" && it != "0x0" }
        val hostname = XIntentPreferences.getHostname(context)
        val resolvedBridge = originBridge ?: XIntentPreferences.getPrimaryBridge(context)
        val serverUrl = resolvedBridge.normalizedUrl

        val sessionPayload = JSONObject().apply {
            put("appId", cardApp)
            put("cardId", cardId)
            put("runtimeHost", hostname)
        }
        val newCardWin = try {
            val res = executeJsonPost("$serverUrl/api/card-session", sessionPayload, connectTimeoutMs = 4000, readTimeoutMs = 4000)
            if (res.isSuccess) JSONObject(res.text).optString("cardWin", "") else ""
        } catch (_: Exception) {
            ""
        }

        val responseEvent = when (intentName) {
            "xhtml.LoadCard" -> "xhtml.LoadCardResponse"
            "xhtml.LiveMigrate" -> "xhtml.LiveMigrateResponse"
            else -> "sys.LiveMigrateResponse"
        }
        val responseJson = JSONObject().apply {
            put("event", responseEvent)
            put("intent", responseEvent)
            put("disposition", "final")
            put("status", "ok")
            put("host", hostname)
            put("cardApp", cardApp)
            put("cardId", cardId)
            if (oldCardWin.isNotBlank()) put("oldCardWin", oldCardWin)
            if (!stateBlob.isNullOrBlank()) put("stateBlob", stateBlob)
            if (newCardWin.isNotBlank()) {
                put("newCardWin", newCardWin)
                put("remoteWin", newCardWin)
                put("cardWin", newCardWin)
            }
            put("controlWord", 2)
            if (txId != 0) put("txId", txId)
        }
        webSocket.send(responseJson.toString())
        XIntentLogManager.addLog("[$intentName 📥] Accepted card $cardApp/$cardId -> newCardWin=$newCardWin on $hostname (bridge=${resolvedBridge.name})")

        if (intentName == "sys.LiveMigrate") {
            try {
                Thread.sleep(120)
            } catch (_: InterruptedException) {}
        }

        val activeInstance = CardsActivity.instance
        if (activeInstance != null) {
            activeInstance.openIncomingMigratedCard(cardApp, cardId, newCardWin, stateBlob, resolvedBridge)
        } else {
            try {
                val launchIntent = android.content.Intent(context, CardsActivity::class.java).apply {
                    addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    putExtra(CardsActivity.EXTRA_APP_NAME, cardApp)
                    putExtra(CardsActivity.EXTRA_CARD_NAME, cardId)
                    putExtra(CardsActivity.EXTRA_BRIDGE_ID, resolvedBridge.id)
                    putExtra(CardsActivity.EXTRA_BRIDGE_URL, resolvedBridge.normalizedUrl)
                    if (newCardWin.isNotBlank()) putExtra(CardsActivity.EXTRA_CARD_WIN, newCardWin)
                    if (!stateBlob.isNullOrBlank()) putExtra(CardsActivity.EXTRA_HYDRATE_BLOB, stateBlob)
                }
                context.startActivity(launchIntent)
            } catch (e: Exception) {
                Log.w(TAG, "Unable to launch CardsActivity for incoming $intentName: ${e.message}")
            }
        }
    }

    private fun handleWsAudioPlay(webSocket: WebSocket, json: JSONObject, txId: Int) {
        val rawRes = CardsActivity.instance?.triggerLocalAudioPlay(json.toString()) ?: "{}"
        val resObj = JSONObject(rawRes).apply {
            put("event", "XAudioPlayResponseV0")
            put("status", 200)
            if (txId != 0) put("txId", txId)
        }
        webSocket.send(resObj.toString())
        XIntentLogManager.addLog("[XAudioSink 🔊] Sent XAudioPlayResponseV0 for txId $txId over WebSocket")
    }

    private fun handleWsAudioControl(webSocket: WebSocket, json: JSONObject, txId: Int) {
        val resJsonStr = CardsActivity.instance?.triggerLocalAudioControl(json.toString()) ?: JSONObject().apply {
            put("event", "XAudioControlResponseV0")
            put("status", 200)
            if (txId != 0) put("txId", txId)
        }.toString()
        webSocket.send(resJsonStr)
        XIntentLogManager.addLog("[XAudioSink 🔊] Sent XAudioControlResponseV0 for txId $txId over WebSocket")
    }

    private fun handleWsTts(webSocket: WebSocket, json: JSONObject, txId: Int) {
        val fallback = JSONObject().apply {
            put("intent", "ui.TextToSpeechResponse")
            put("status", "ok")
            put("message", "Speaking via local Android TTS")
            put("disposition", "final")
        }.toString()
        val rawRes = CardsActivity.instance?.triggerLocalTts(json.toString()) ?: fallback
        val resObj = JSONObject(rawRes).apply {
            put("event", "ui.TextToSpeechResponse")
            put("controlWord", 2)
            if (txId != 0) put("txId", txId)
        }
        webSocket.send(resObj.toString())
        XIntentLogManager.addLog("[ui.TextToSpeech 🗣️] Sent ui.TextToSpeechResponse for txId $txId over WebSocket")
    }

    private fun handleWsDataTransfer(
        webSocket: WebSocket,
        json: JSONObject,
        txId: Int,
        intentName: String,
        context: Context,
        originBridge: BridgeConfig?,
    ) {
        val request = IncomingTransferManager.enqueueIncomingTransfer(
            context.applicationContext,
            intentName,
            json,
            serverUrl = originBridge?.normalizedUrl,
        )
        val posted = IncomingTransferManager.showTransferNotification(context.applicationContext, request)
        val sizeStr = IncomingTransferManager.formatFileSize(request.effectiveSizeBytes)
        val details = buildString {
            append(request.effectiveFileName)
            append(" (")
            append(request.effectiveMimeType)
            if (sizeStr.isNotBlank()) append(", $sizeStr")
            if (!request.dataBlobHex.isNullOrBlank()) append(", blob=${request.dataBlobHex}")
            if (originBridge != null) append(", bridge=${originBridge.name}")
            append(")")
        }
        XIntentLogManager.addLog("[$intentName 📥] Data transfer request: $details -> notification ${if (posted) "posted" else "blocked"}")

        if (txId != 0) {
            val responseEvent = when (intentName) {
                "ui.Copy" -> "ui.CopyResponse"
                "fs.SaveAs" -> "fs.SaveAsResponse"
                "fs.SendTo" -> "fs.SendToResponse"
                else -> "${intentName}Response"
            }
            val resObj = JSONObject().apply {
                put("event", responseEvent)
                put("intent", responseEvent)
                put("status", "ok")
                put("message", if (posted) "Data transfer notification posted on Android" else "Data transfer queued on Android")
                put("transferId", request.transferId)
                put("disposition", "final")
                put("controlWord", 2)
                put("txId", txId)
            }
            webSocket.send(resObj.toString())
        }
    }

    suspend fun sendTextProcessIntent(
        context: Context,
        text: String,
        targetApp: String = "cool-clips",
        canReplace: Boolean = false,
        namespace: String = "ui",
        action: String = "TextProcess",
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, targetApp)
        val fullUrl = "${targetBridge.normalizedUrl}/intent/$namespace/$action?app=$targetApp"
        val logPrefix = "[$namespace.$action -> $targetApp@${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Processing text: \"$text\"")

        try {
            val payload = JSONObject().apply {
                put("intent", "$namespace.$action")
                put("app", targetApp)
                put("text", text)
                put("canReplace", canReplace)
                put("controlWord", 1)
            }
            val res = executeJsonPost(fullUrl, payload, connectTimeoutMs = 10000, readTimeoutMs = 15000)
            val replacement = XIntentCatalogParser.extractReplacementText(res.text) ?: ""
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> Processed text")
                return@withContext XIntentClient.Result(success = true, responseBody = res.text, replacementText = replacement)
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending $namespace.$action to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, errorMessage = e.message ?: "Network error")
        }
    }

    suspend fun sendBridgePeerIntent(context: Context, bridge: BridgeConfig): XIntentClient.Result {
        val peerLabel = bridge.name.ifBlank { bridge.normalizedUrl }
        val result = sendBridgeControlIntent(context, "Peer", peerLabel, "Peering", "Peered", explicitBridge = bridge)
        if (result.success) {
            withContext(Dispatchers.Main) {
                val existingWs = XIntentTransport.getWebSocket(bridge.id)
                if (XIntentTransport.getBridgeState(bridge.id) == XIntentTransport.WebSocketState.CONNECTED && existingWs != null) {
                    XIntentTransport.sendBridgeAdvertise(context.applicationContext, existingWs, bridge.name)
                } else {
                    XIntentClient.connectBridge(context.applicationContext, bridge)
                }
            }
        }
        return result
    }

    suspend fun sendBridgeUnpeerIntent(context: Context, bridge: BridgeConfig): XIntentClient.Result {
        val peerLabel = bridge.name.ifBlank { bridge.normalizedUrl }
        withContext(Dispatchers.Main) {
            val state = XIntentTransport.getBridgeState(bridge.id)
            if (state == XIntentTransport.WebSocketState.CONNECTED ||
                state == XIntentTransport.WebSocketState.CONNECTING
            ) {
                XIntentTransport.disconnectBridge(context.applicationContext, bridge.id)
            }
        }
        return sendBridgeControlIntent(context, "Unpeer", peerLabel, "Unpeering", "Unpeered", explicitBridge = bridge)
    }

    suspend fun sendBridgePeerIntent(context: Context, peerHost: String): XIntentClient.Result {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, peerHost)
        val result = sendBridgeControlIntent(context, "Peer", peerHost, "Peering", "Peered", explicitBridge = targetBridge)
        if (result.success) {
            withContext(Dispatchers.Main) {
                val existingWs = XIntentTransport.getWebSocket(targetBridge.id)
                if (XIntentTransport.getBridgeState(targetBridge.id) == XIntentTransport.WebSocketState.CONNECTED && existingWs != null) {
                    XIntentTransport.sendBridgeAdvertise(context.applicationContext, existingWs, targetBridge.name)
                } else {
                    XIntentClient.connectBridge(context.applicationContext, targetBridge)
                }
            }
        }
        return result
    }

    suspend fun sendBridgeUnpeerIntent(context: Context, peerHost: String): XIntentClient.Result {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, peerHost)
        withContext(Dispatchers.Main) {
            val state = XIntentTransport.getBridgeState(targetBridge.id)
            if (state == XIntentTransport.WebSocketState.CONNECTED ||
                state == XIntentTransport.WebSocketState.CONNECTING
            ) {
                XIntentTransport.disconnectBridge(context.applicationContext, targetBridge.id)
            }
        }
        return sendBridgeControlIntent(context, "Unpeer", peerHost, "Unpeering", "Unpeered", explicitBridge = targetBridge)
    }

    private suspend fun sendBridgeControlIntent(
        context: Context,
        action: String,
        peerHost: String,
        ingVerb: String,
        edVerb: String,
        explicitBridge: BridgeConfig? = null,
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = explicitBridge ?: BridgeRegistry.resolveTargetBridge(context, peerHost)
        val fullUrl = "${targetBridge.normalizedUrl}/intent/bridge/$action"
        val logPrefix = "[bridge.$action]"
        XIntentLogManager.addLog("$logPrefix $ingVerb with host $peerHost via ${targetBridge.name}...")

        try {
            val payload = JSONObject().apply {
                put("event", "bridge.$action")
                put("peerHost", peerHost)
                put("app", XIntentPreferences.getAdvertisedName(context))
                if (action == "Peer") {
                    put("manifest", XIntentPreferences.getManifest(context))
                    put("udpPort", XIntentPreferences.getUdpPort(context))
                }
            }
            val res = executeJsonPost(fullUrl, payload, connectTimeoutMs = 5000, readTimeoutMs = 5000)
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> $edVerb with $peerHost")
                return@withContext XIntentClient.Result(success = true)
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending bridge.$action to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, errorMessage = e.message ?: "Network error")
        }
    }

    private fun decodeBase64Safely(dataType: String, data: String): ByteArray? {
        if (dataType != "base64" || data.isBlank()) return null
        return try {
            Base64.decode(data, Base64.DEFAULT)
        } catch (_: Exception) {
            try { Base64.decode(data, Base64.NO_WRAP) } catch (_: Exception) { null }
        }
    }

    suspend fun sendMediaTranscodeIntent(
        context: Context,
        name: String,
        type: String,
        size: Long,
        dataType: String,
        data: String,
        targetAccept: String = "*/*",
        targetApp: String = "cool-transcoder",
        inputStream: InputStream? = null,
        preferMinimal: Boolean = true,
        onUploadProgress: ((Long, Long) -> Unit)? = null,
        onTranscodeProgress: ((Float) -> Unit)? = null,
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, targetApp)
        val fullUrl = "${targetBridge.normalizedUrl}/intent/media/Transcode?app=$targetApp"
        val logPrefix = "[media.Transcode -> $targetApp@${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Transcoding $name ($type) for target accept: $targetAccept (preferMinimal=$preferMinimal)")

        try {
            val uploadedBlobId = when {
                inputStream != null -> XIntentBlobClient.uploadXBlob(
                    context, name, type, inputStream, size, onUploadProgress, baseUrl = targetBridge.normalizedUrl
                )
                else -> {
                    val bytesToUpload = decodeBase64Safely(dataType, data)
                    if (bytesToUpload != null && bytesToUpload.isNotEmpty()) {
                        XIntentBlobClient.uploadXBlob(
                            context, name, type, bytesToUpload.inputStream(), bytesToUpload.size.toLong(),
                            onUploadProgress, baseUrl = targetBridge.normalizedUrl
                        )
                    } else null
                }
            }

            val payload = JSONObject().apply {
                put("intent", "media.Transcode")
                put("app", targetApp)
                put("title", name)
                put("type", type)
                put("targetCodecs", targetAccept)
                put("accept", targetAccept)
                put("controlWord", 1)
                if (preferMinimal) {
                    put("Prefer", "return=minimal")
                }
                if (uploadedBlobId == null) {
                    if (dataType == "url" && data.isNotBlank()) {
                        put("url", data)
                    } else if (dataType.isNotBlank()) {
                        put("dataType", dataType)
                        put("data", data)
                    }
                }
            }
            val extraHeaders = if (preferMinimal) mapOf("Prefer" to "return=minimal") else emptyMap()
            var finalResponseJson: JSONObject? = null
            var attachedRespBlobId: String? = null

            val res = executeStreamingJsonPost(
                fullUrl = fullUrl,
                payload = payload,
                connectTimeoutMs = 15000,
                readTimeoutMs = 300000,
                attachedBlobId = uploadedBlobId,
                extraHeaders = extraHeaders,
            ) { evtJson, partHeaders ->
                val evtName = evtJson.optString("event", "")
                if (evtName == "ui.Progress") {
                    val pct = evtJson.optDouble("percent", 0.0).toFloat().coerceIn(0f, 1f)
                    XIntentLogManager.addLog("$logPrefix ui.Progress: ${(pct * 100).toInt()}%")
                    onTranscodeProgress?.invoke(pct)
                } else if (evtName == "media.TranscodeResponseV0" || evtJson.has("url") || !partHeaders["X-Attached-Blob-Id"].isNullOrBlank() || !partHeaders["x-attached-blob-id"].isNullOrBlank()) {
                    val headerBlob = partHeaders["X-Attached-Blob-Id"] ?: partHeaders["x-attached-blob-id"]
                    if (!headerBlob.isNullOrBlank()) {
                        val parsed = XIntentProtocolParser.parseBlobId(headerBlob)
                        attachedRespBlobId = if (parsed != null && parsed > 0) XIntentProtocolParser.formatBlobIdHex(parsed) else headerBlob
                    }
                    finalResponseJson = evtJson
                }
            }
            if (res.isSuccess) {
                val bodyStr = finalResponseJson?.toString() ?: res.text
                XIntentLogManager.addLog("$logPrefix SUCCESS -> Transcode completed (attachedBlobId=$attachedRespBlobId)")
                return@withContext XIntentClient.Result(
                    success = true,
                    responseBody = bodyStr,
                    attachedBlobId = attachedRespBlobId ?: "",
                )
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code}): ${res.text}")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}: ${res.text}")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending media.Transcode to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, errorMessage = e.message ?: "Network error")
        }
    }

    suspend fun sendFindDevicesIntent(context: Context): XIntentClient.Result = withContext(Dispatchers.IO) {
        val bridges = XIntentPreferences.getActiveBridges(context).ifEmpty {
            listOf(XIntentPreferences.getPrimaryBridge(context))
        }
        val logPrefix = "[media.FindDevices]"
        XIntentLogManager.addLog("$logPrefix Scanning for media.Play devices across ${bridges.size} bridge(s)...")
        var lastBody = ""
        var anySuccess = false
        var lastError = "Network error"
        for (bridge in bridges) {
            val fullUrl = "${bridge.normalizedUrl}/intent/media/FindDevices"
            try {
                val payload = JSONObject().apply {
                    put("intent", "media.FindDevices")
                }
                val res = executeJsonPost(fullUrl, payload, 5000, 8000)
                if (res.isSuccess) {
                    anySuccess = true
                    lastBody = res.text
                    XIntentLogManager.addLog("$logPrefix SUCCESS on ${bridge.name}")
                } else {
                    lastError = "HTTP ${res.code}"
                    XIntentLogManager.addLog("$logPrefix FAILED on ${bridge.name} (${res.code})")
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error sending media.FindDevices to $fullUrl", e)
                lastError = e.message ?: "Network error"
                XIntentLogManager.addLog("$logPrefix ERROR on ${bridge.name}: ${e.message}")
            }
        }
        if (anySuccess) {
            XIntentClient.Result(success = true, responseBody = lastBody)
        } else {
            XIntentClient.Result(success = false, errorMessage = lastError)
        }
    }

    suspend fun sendMediaPlayIntent(
        context: Context,
        name: String,
        type: String,
        size: Long,
        dataType: String,
        data: String,
        targetApp: String,
        title: String = name,
        dataBlob: String? = null,
        xblobType: String? = null,
        inputStream: InputStream? = null,
        onUploadProgress: ((Long, Long) -> Unit)? = null,
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, targetApp, XIntentPreferences.getAudioRoutingMode(context))
        val fullUrl = "${targetBridge.normalizedUrl}/intent/media/Play?app=$targetApp"
        val logPrefix = "[media.Play -> $targetApp@${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Playing media: $title ($type, dataBlob=${dataBlob ?: "none"})")

        try {
            val resolvedBlobId = dataBlob ?: if (inputStream != null) {
                XIntentBlobClient.uploadXBlob(
                    context, name, type, inputStream, size, onUploadProgress, baseUrl = targetBridge.normalizedUrl
                )
            } else null

            val payload = JSONObject().apply {
                put("intent", "media.Play")
                put("app", targetApp)
                put("title", title)
                put("mimeType", type)
                put("size", size)
                if (resolvedBlobId.isNullOrBlank()) {
                    if (dataType == "url") {
                        put("url", data)
                    } else if (dataType.isNotBlank()) {
                        put("dataType", dataType)
                        put("data", data)
                    }
                }
            }
            val res = executeJsonPost(fullUrl, payload, 15000, 30000, attachedBlobId = resolvedBlobId)
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> Sent to $targetApp")
                return@withContext XIntentClient.Result(success = true)
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending media.Play to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, errorMessage = e.message ?: "Network error")
        }
    }

    suspend fun sendTextToSpeechIntent(
        context: Context,
        text: String,
        voice: String = "default",
        speed: Number = 1.0,
        targetApp: String = "cool-tts",
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, targetApp, XIntentPreferences.getTtsRoutingMode(context))
        val fullUrl = "${targetBridge.normalizedUrl}/intent/ui/TextToSpeech?app=$targetApp"
        val logPrefix = "[ui.TextToSpeech -> $targetApp@${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Speaking text: \"$text\"")

        try {
            val payload = JSONObject().apply {
                put("intent", "ui.TextToSpeech")
                put("app", targetApp)
                put("text", text)
                put("voice", voice)
                put("speed", speed)
                put("rate", speed)
                put("speechRate", speed)
                put("Accept", "*")
                put("controlWord", 1)
            }
            val res = executeJsonPost(fullUrl, payload, 10000, 15000)
            val (_, audioBytes) = XIntentProtocolParser.parseMultipartRawBytes(res.rawBytes)
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> TTS processed")
                return@withContext XIntentClient.Result(success = true, rawBytes = audioBytes ?: ByteArray(0))
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}")
        } catch (e: Exception) {
            val errorMsg = formatConnectError(targetBridge, targetApp, e)
            Log.e(TAG, "Error sending ui.TextToSpeech to $fullUrl: $errorMsg", e)
            XIntentLogManager.addLog("$logPrefix ERROR: $errorMsg")
            XIntentClient.Result(success = false, errorMessage = errorMsg)
        }
    }

    private suspend fun resolveSendToBlobId(
        context: Context,
        baseUrl: String,
        name: String,
        type: String,
        size: Long,
        dataType: String,
        data: String,
        rawBytes: ByteArray?,
        inputStream: InputStream?,
        onProgress: ((Long, Long) -> Unit)?,
    ): String? {
        if (inputStream != null) {
            return XIntentBlobClient.uploadXBlob(context, name, type, inputStream, size, onProgress, baseUrl = baseUrl)
        }
        val bytes = rawBytes ?: decodeBase64Safely(dataType, data) ?: return null
        if (bytes.isEmpty()) return null
        return XIntentBlobClient.uploadXBlob(
            context, name, type, bytes.inputStream(), bytes.size.toLong(), onProgress, baseUrl = baseUrl
        )
    }

    suspend fun sendSendToIntent(
        context: Context,
        name: String,
        type: String,
        size: Long,
        dataType: String,
        data: String,
        targetApp: String = "cool-clips",
        rawBytes: ByteArray? = null,
        inputStream: InputStream? = null,
        onProgress: ((Long, Long) -> Unit)? = null,
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, targetApp, XIntentPreferences.getFsRoutingMode(context))
        val fullUrl = "${targetBridge.normalizedUrl}/intent/fs/SendTo?app=$targetApp"
        val logPrefix = "[fs.SendTo -> $targetApp@${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Sending file: $name ($type, $size bytes)")

        try {
            val uploadedBlobId = resolveSendToBlobId(
                context, targetBridge.normalizedUrl, name, type, size, dataType, data, rawBytes, inputStream, onProgress
            )
            val payload = JSONObject().apply {
                put("intent", "fs.SendTo")
                put("app", targetApp)
                put("name", name)
                put("mimeType", type)
                put("size", size)
                if (uploadedBlobId == null && dataType.isNotBlank()) {
                    put("dataType", dataType)
                    put("data", data)
                }
            }
            val res = executeJsonPost(fullUrl, payload, 15000, 30000, uploadedBlobId)
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> Sent to $targetApp")
                return@withContext XIntentClient.Result(success = true)
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending fs.SendTo to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, errorMessage = e.message ?: "Network error")
        }
    }

    suspend fun sendPickFileIntent(
        context: Context,
        holdOpenForWrite: Boolean = false,
        targetApp: String = "cool-clips",
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val targetBridge = BridgeRegistry.resolveTargetBridge(context, targetApp, XIntentPreferences.getFsRoutingMode(context))
        val fullUrl = "${targetBridge.normalizedUrl}/intent/fs/PickFile?app=$targetApp"
        val logPrefix = "[fs.PickFile -> $targetApp@${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Requesting file pick from $targetApp...")

        try {
            val payload = JSONObject().apply {
                put("intent", "fs.PickFile")
                put("app", targetApp)
                put("holdOpenForWrite", holdOpenForWrite)
                put("controlWord", 1)
            }
            val res = executeJsonPost(fullUrl, payload, 10000, 30000)
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> Pick file completed (${res.rawBytes.size} bytes)")
                return@withContext XIntentClient.Result(success = true, responseBody = res.text, rawBytes = res.rawBytes)
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
            XIntentClient.Result(success = false, errorMessage = "HTTP ${res.code}")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending fs.PickFile to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, errorMessage = e.message ?: "Network error")
        }
    }

    suspend fun dispatchCrossBridgeIntent(
        context: Context,
        intentName: String,
        payloadJson: String,
        originBridge: BridgeConfig,
    ): XIntentClient.Result = withContext(Dispatchers.IO) {
        val rawPayload = try {
            JSONObject(payloadJson)
        } catch (_: Exception) {
            JSONObject()
        }
        val targetApp = rawPayload.optString("app", "")
        val targetBridge = BridgeRegistry.resolveTargetBridge(
            context = context,
            targetApp = targetApp,
            fallbackBridge = originBridge,
        )
        val nattedPayload = XBlobNatManager.natIntentPayloadBlobs(rawPayload, originBridge, targetBridge)
        val attachedBlob = nattedPayload.optString("dataBlob", "")
            .ifBlank { nattedPayload.optString("blobId", "") }
            .takeIf { it.isNotBlank() }

        val parts = intentName.split('.', limit = 2)
        val namespace = parts.getOrElse(0) { "ui" }.ifBlank { "ui" }
        val action = parts.getOrElse(1) { intentName }.ifBlank { intentName }
        val encodedApp = java.net.URLEncoder.encode(targetApp.ifBlank { "localhost" }, "UTF-8")
        val fullUrl = "${targetBridge.normalizedUrl}/intent/$namespace/$action?app=$encodedApp"
        val logPrefix = "[CrossBridge $intentName ${originBridge.name}->${targetBridge.name}]"
        XIntentLogManager.addLog("$logPrefix Forwarding to $fullUrl (blob=${attachedBlob ?: "none"})")

        try {
            val res = executeJsonPost(
                fullUrl = fullUrl,
                payload = nattedPayload,
                connectTimeoutMs = 15000,
                readTimeoutMs = 30000,
                attachedBlobId = attachedBlob,
                extraHeaders = mapOf(
                    "X-Forwarded-By" to "flammenwerfer-web-card",
                    "X-Origin-Host" to originBridge.name,
                ),
            )
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS (${res.code})")
                XIntentClient.Result(success = true, statusCode = res.code, responseBody = res.text, rawBytes = res.rawBytes)
            } else {
                XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
                XIntentClient.Result(success = false, statusCode = res.code, errorMessage = "HTTP ${res.code}", responseBody = res.text)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error forwarding cross-bridge intent $intentName to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            XIntentClient.Result(success = false, statusCode = 500, errorMessage = e.message ?: "Network error")
        }
    }

    suspend fun sendXBlobBroadcast(
        context: Context,
        blobId: Long = 0L,
        name: String = "",
        type: String = "*/*",
        size: Long = 0L,
        dataType: String = "",
        data: String = "",
        blobIdHex: String = if (blobId > 0) XIntentProtocolParser.formatBlobIdHex(blobId) else "",
        hostName: String = XIntentPreferences.getHostname(context),
        version: Int = 1,
        targetBridgeUrl: String? = null,
    ): Boolean = withContext(Dispatchers.IO) {
        val baseUrl = targetBridgeUrl?.trim()?.removeSuffix("/")?.takeIf { it.isNotBlank() }
            ?: XIntentPreferences.getServerUrl(context)
        val fullUrl = "$baseUrl/intent/sys/BroadcastXBlob"
        val logPrefix = "[XBlob Broadcast]"
        XIntentLogManager.addLog("$logPrefix Broadcasting version $version of $blobIdHex on host $hostName...")

        try {
            val payload = JSONObject().apply {
                put("intent", "sys.BroadcastXBlob")
                put("blobId", blobIdHex)
                put("hostName", hostName)
                put("version", version)
                putOptIfNotBlank("name", name)
                putOptIfNotBlank("mimeType", type)
                if (size > 0) put("size", size)
                putOptIfNotBlank("dataType", dataType)
                putOptIfNotBlank("data", data)
            }
            val res = executeJsonPost(fullUrl, payload, 5000, 5000)
            if (res.isSuccess) {
                XIntentLogManager.addLog("$logPrefix SUCCESS -> Broadcast registered")
                return@withContext true
            }
            XIntentLogManager.addLog("$logPrefix FAILED (${res.code})")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending XBlob Broadcast to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
        }
        false
    }

    private fun JSONObject.putOptIfNotBlank(key: String, value: String) {
        if (value.isNotBlank()) put(key, value)
    }

    private val ERRNO_IN_MESSAGE_REGEX = Regex("""\bfailed:\s*(E[A-Z0-9]{2,})\b""")

    private val SOCKET_MESSAGE_TO_ERRNO = listOf(
        "software caused connection abort" to "ECONNABORTED",
        "connection reset" to "ECONNRESET",
        "connection refused" to "ECONNREFUSED",
        "broken pipe" to "EPIPE",
        "no route to host" to "EHOSTUNREACH",
        "network is unreachable" to "ENETUNREACH",
        "connection timed out" to "ETIMEDOUT",
        "host is down" to "EHOSTDOWN",
    )

    internal fun formatTargetHostApp(bridge: BridgeConfig, targetApp: String): String {
        val cleanApp = targetApp.trim()
        if (cleanApp.contains(':')) return cleanApp
        val host = bridge.name.trim().ifBlank { bridge.normalizedUrl }
        return when {
            host.isNotBlank() && cleanApp.isNotBlank() -> "$host:$cleanApp"
            cleanApp.isNotBlank() -> cleanApp
            else -> host
        }
    }

    internal fun formatNetworkException(e: Throwable): String {
        val errno = extractPosixErrno(e)
        val detail = errno ?: e.message?.trim()?.takeIf { it.isNotBlank() } ?: "Network error"
        return "${e.javaClass.name}: $detail"
    }

    internal fun formatConnectError(bridge: BridgeConfig, targetApp: String, e: Throwable): String {
        val hostApp = formatTargetHostApp(bridge, targetApp)
        return "unable to connect to $hostApp: ${formatNetworkException(e)}"
    }

    private fun extractPosixErrno(root: Throwable): String? {
        var cur: Throwable? = root
        var depth = 0
        while (cur != null && depth < 8) {
            val msg = cur.message.orEmpty()
            ERRNO_IN_MESSAGE_REGEX.find(msg)?.groupValues?.getOrNull(1)?.let { return it }
            val lower = msg.lowercase()
            for ((phrase, symbol) in SOCKET_MESSAGE_TO_ERRNO) {
                if (lower.contains(phrase)) return symbol
            }
            cur = cur.cause
            depth++
        }
        return null
    }
}
