package org.xintent.flammenwerfer.net

import android.content.Context
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONObject
import org.xintent.flammenwerfer.config.BridgeConfig
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.core.XIntentLogManager
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

object XIntentTransport {
    private const val TAG = "XIntentClient"

    enum class WebSocketState {
        DISCONNECTED,
        CONNECTING,
        CONNECTED,
        ERROR
    }

    enum class UdpState {
        DISCONNECTED,
        LISTENING,
        ERROR
    }

    private class BridgeSession(
        @Volatile var bridge: BridgeConfig,
        @Volatile var webSocket: WebSocket? = null,
        @Volatile var state: WebSocketState = WebSocketState.DISCONNECTED,
        @Volatile var manualDisconnectRequested: Boolean = false,
        @Volatile var reconnectAttempt: Int = 0,
        @Volatile var reconnectJob: Job? = null,
    )

    fun createTrustAllOkHttpClient(): OkHttpClient {
        return try {
            val trustAllCerts = arrayOf<TrustManager>(
                object : X509TrustManager {
                    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                    override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
                }
            )
            val sslContext = SSLContext.getInstance("SSL")
            sslContext.init(null, trustAllCerts, SecureRandom())

            HttpsURLConnection.setDefaultSSLSocketFactory(sslContext.socketFactory)
            HttpsURLConnection.setDefaultHostnameVerifier { _, _ -> true }

            OkHttpClient.Builder()
                .sslSocketFactory(sslContext.socketFactory, trustAllCerts[0] as X509TrustManager)
                .hostnameVerifier { _, _ -> true }
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.SECONDS)
                .pingInterval(25, TimeUnit.SECONDS)
                .build()
        } catch (e: Exception) {
            OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.SECONDS)
                .pingInterval(25, TimeUnit.SECONDS)
                .build()
        }
    }

    val okHttpClient: OkHttpClient by lazy { createTrustAllOkHttpClient() }

    private val sessions = ConcurrentHashMap<String, BridgeSession>()

    val activeWebSocket: WebSocket?
        get() = sessions.values.firstOrNull { it.state == WebSocketState.CONNECTED }?.webSocket
            ?: sessions.values.firstOrNull { it.webSocket != null }?.webSocket

    fun getWebSocket(bridgeId: String): WebSocket? = sessions[bridgeId]?.webSocket

    fun getBridgeState(bridgeId: String): WebSocketState =
        sessions[bridgeId]?.state ?: WebSocketState.DISCONNECTED

    fun getBridgeStatesSnapshot(): Map<String, WebSocketState> =
        sessions.mapValues { it.value.state }

    var webSocketState = WebSocketState.DISCONNECTED
        private set

    private val webSocketStateListeners = mutableSetOf<(WebSocketState) -> Unit>()
    private val bridgeStatesListeners = mutableSetOf<(Map<String, WebSocketState>) -> Unit>()

    fun addWebSocketStateListener(listener: (WebSocketState) -> Unit) {
        synchronized(webSocketStateListeners) {
            webSocketStateListeners.add(listener)
        }
        listener(webSocketState)
    }

    fun removeWebSocketStateListener(listener: (WebSocketState) -> Unit) {
        synchronized(webSocketStateListeners) {
            webSocketStateListeners.remove(listener)
        }
    }

    fun addBridgeStatesListener(listener: (Map<String, WebSocketState>) -> Unit) {
        synchronized(bridgeStatesListeners) {
            bridgeStatesListeners.add(listener)
        }
        listener(getBridgeStatesSnapshot())
    }

    fun removeBridgeStatesListener(listener: (Map<String, WebSocketState>) -> Unit) {
        synchronized(bridgeStatesListeners) {
            bridgeStatesListeners.remove(listener)
        }
    }

    private fun computeAggregateState(): WebSocketState {
        val states = sessions.values.map { it.state }
        return when {
            states.any { it == WebSocketState.CONNECTED } -> WebSocketState.CONNECTED
            states.any { it == WebSocketState.CONNECTING } -> WebSocketState.CONNECTING
            states.any { it == WebSocketState.ERROR } -> WebSocketState.ERROR
            else -> WebSocketState.DISCONNECTED
        }
    }

    private fun notifyStateChanged() {
        val aggregate = computeAggregateState()
        webSocketState = aggregate
        val wsListenersCopy: List<(WebSocketState) -> Unit>
        synchronized(webSocketStateListeners) {
            wsListenersCopy = webSocketStateListeners.toList()
        }
        wsListenersCopy.forEach { it(aggregate) }

        val snapshot = getBridgeStatesSnapshot()
        val bridgeListenersCopy: List<(Map<String, WebSocketState>) -> Unit>
        synchronized(bridgeStatesListeners) {
            bridgeListenersCopy = bridgeStatesListeners.toList()
        }
        bridgeListenersCopy.forEach { it(snapshot) }
    }

    fun updateBridgeState(bridgeId: String, newState: WebSocketState) {
        sessions[bridgeId]?.let { it.state = newState }
        notifyStateChanged()
    }

    var udpState = UdpState.DISCONNECTED
        private set

    private val udpStateListeners = mutableSetOf<(UdpState) -> Unit>()

    fun addUdpStateListener(listener: (UdpState) -> Unit) {
        synchronized(udpStateListeners) {
            udpStateListeners.add(listener)
        }
        listener(udpState)
    }

    fun removeUdpStateListener(listener: (UdpState) -> Unit) {
        synchronized(udpStateListeners) {
            udpStateListeners.remove(listener)
        }
    }

    fun updateUdpState(newState: UdpState) {
        udpState = newState
        val copy: List<(UdpState) -> Unit>
        synchronized(udpStateListeners) {
            copy = udpStateListeners.toList()
        }
        copy.forEach { it(newState) }
    }

    private var udpSocket: DatagramSocket? = null
    private var udpJob: Job? = null
    private val udpScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    fun startUdpWakeListener(context: Context, onDemandConnect: (Context) -> Unit) {
        stopUdpWakeListener()
        val port = XIntentPreferences.getUdpPort(context)

        udpJob = udpScope.launch {
            try {
                val socket = DatagramSocket(port)
                udpSocket = socket
                updateUdpState(UdpState.LISTENING)
                XIntentLogManager.addLog("[UDP 🟢] Listening for wake-up pings on UDP port $port...")

                val buffer = ByteArray(1024)
                while (isActive && !socket.isClosed) {
                    val packet = DatagramPacket(buffer, buffer.size)
                    socket.receive(packet)
                    val msg = String(packet.data, 0, packet.length, Charsets.UTF_8).trim()
                    val senderIp = packet.address?.hostAddress ?: "unknown"

                    XIntentLogManager.addLog("[UDP 🔔] Received wake-up ping from $senderIp:$port: ${msg.ifBlank { "ping" }}")

                    val activeBridges = XIntentPreferences.getActiveBridges(context.applicationContext)
                    val hasDisconnected = activeBridges.any { b ->
                        val st = getBridgeState(b.id)
                        st != WebSocketState.CONNECTED && st != WebSocketState.CONNECTING
                    }
                    if (hasDisconnected) {
                        XIntentLogManager.addLog("[UDP 🔔] Opening WebSocket(s) to bridge(s) on demand...")
                        withContext(Dispatchers.Main) {
                            onDemandConnect(context.applicationContext)
                        }
                    }
                }
            } catch (e: Exception) {
                if (isActive) {
                    Log.e(TAG, "UDP wake listener error", e)
                    updateUdpState(UdpState.ERROR)
                    XIntentLogManager.addLog("[UDP 🔴] Listener error on port $port: ${e.message ?: "Socket error"}")
                }
            } finally {
                updateUdpState(UdpState.DISCONNECTED)
            }
        }
    }

    fun stopUdpWakeListener() {
        try {
            udpSocket?.close()
        } catch (_: Exception) {}
        udpSocket = null
        udpJob?.cancel()
        udpJob = null
        updateUdpState(UdpState.DISCONNECTED)
    }

    private var lastRawBytesCallback: ((BridgeConfig, WebSocket, ByteArray, Context) -> Unit)? = null

    fun resetWsIdleTimer(context: Context, onDisconnect: () -> Unit) {
        // Keep WebSockets alive while connected (e.g. behind Tailscale/NAT where UDP wake cannot reach phone)
    }

    private fun scheduleReconnect(context: Context, session: BridgeSession) {
        if (session.manualDisconnectRequested) return
        val callback = lastRawBytesCallback ?: return
        session.reconnectJob?.cancel()
        val delayMs = (2000L * (1 shl session.reconnectAttempt.coerceAtMost(4))).coerceAtMost(30000L)
        session.reconnectAttempt++
        val bridge = session.bridge
        session.reconnectJob = CoroutineScope(Dispatchers.IO).launch {
            XIntentLogManager.addLog("[WebSocket 🔄 ${bridge.name}] Reconnecting in ${delayMs / 1000}s (attempt #${session.reconnectAttempt})...")
            delay(delayMs)
            if (!session.manualDisconnectRequested &&
                session.state != WebSocketState.CONNECTED &&
                session.state != WebSocketState.CONNECTING
            ) {
                connectBridge(context.applicationContext, bridge, callback)
            }
        }
    }

    fun sendBridgeAdvertise(context: Context, webSocket: WebSocket, bridgeName: String = "") {
        try {
            val advertisedName = XIntentPreferences.getAdvertisedName(context)
            val manifest = XIntentPreferences.getManifest(context)
            val advertiseJson = JSONObject().apply {
                put("event", "bridge.Advertise")
                put("app", advertisedName)
                put("manifest", manifest)
            }
            webSocket.send(advertiseJson.toString())
            val suffix = if (bridgeName.isNotBlank()) " to $bridgeName" else ""
            XIntentLogManager.addLog("[bridge.Advertise] Advertised $advertisedName$suffix")
            Log.i(TAG, "Sent bridge.Advertise over WebSocket for $advertisedName$suffix")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending bridge.Advertise", e)
            XIntentLogManager.addLog("[bridge.Advertise 🔴] Failed to send advertisement: ${e.message}")
        }
    }

    fun sendBridgeDeadvertise(context: Context, webSocket: WebSocket, bridgeName: String = "") {
        try {
            val advertisedName = XIntentPreferences.getAdvertisedName(context)
            val deadvertiseJson = JSONObject().apply {
                put("event", "bridge.Deadvertise")
                put("app", advertisedName)
            }
            webSocket.send(deadvertiseJson.toString())
            val suffix = if (bridgeName.isNotBlank()) " on $bridgeName" else ""
            XIntentLogManager.addLog("[bridge.Deadvertise] Sent deadvertise for $advertisedName$suffix")
            Log.i(TAG, "Sent bridge.Deadvertise over WebSocket for $advertisedName$suffix")
        } catch (e: Exception) {
            Log.e(TAG, "Error sending bridge.Deadvertise", e)
            XIntentLogManager.addLog("[bridge.Deadvertise 🔴] Failed to send deadvertise: ${e.message}")
        }
    }

    fun connectBridge(
        context: Context,
        bridge: BridgeConfig,
        onRawBytesReceived: (BridgeConfig, WebSocket, ByteArray, Context) -> Unit,
    ) {
        val httpUrl = bridge.normalizedUrl
        if (httpUrl.isBlank()) return

        lastRawBytesCallback = onRawBytesReceived
        val session = sessions.compute(bridge.id) { _, existing ->
            (existing ?: BridgeSession(bridge)).apply { this.bridge = bridge }
        }!!

        if (session.state == WebSocketState.CONNECTED || session.state == WebSocketState.CONNECTING) {
            return
        }
        session.manualDisconnectRequested = false
        session.reconnectJob?.cancel()

        val appCtx = context.applicationContext
        val advertisedName = XIntentPreferences.getAdvertisedName(appCtx)
        val wsUrl = httpUrl.replace("http://", "ws://").replace("https://", "wss://") + "/xaudio?XAudioSink=$advertisedName"

        XIntentLogManager.addLog("[WebSocket ${bridge.name}] Connecting to $wsUrl...")
        updateBridgeState(bridge.id, WebSocketState.CONNECTING)

        val request = Request.Builder()
            .url(wsUrl)
            .addHeader("Sec-WebSocket-Protocol", "message-http")
            .build()

        val ws = okHttpClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (session.webSocket !== webSocket) return
                session.reconnectAttempt = 0
                Log.i(TAG, "WebSocket connected to ${bridge.name} ($wsUrl) with message-http subprotocol")
                XIntentLogManager.addLog("[WebSocket 🟢 ${bridge.name}] Connected to $wsUrl (message-http)")
                updateBridgeState(bridge.id, WebSocketState.CONNECTED)
                sendBridgeAdvertise(appCtx, webSocket, bridge.name)
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                onRawBytesReceived(session.bridge, webSocket, text.toByteArray(Charsets.UTF_8), appCtx)
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                onRawBytesReceived(session.bridge, webSocket, bytes.toByteArray(), appCtx)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                if (session.webSocket !== webSocket) return
                Log.i(TAG, "WebSocket closing for ${bridge.name} ($code): $reason")
                XIntentLogManager.addLog("[WebSocket 🟡 ${bridge.name}] Closing ($code): $reason")
                updateBridgeState(bridge.id, WebSocketState.DISCONNECTED)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (session.webSocket !== webSocket) return
                Log.i(TAG, "WebSocket closed for ${bridge.name} ($code): $reason")
                session.webSocket = null
                updateBridgeState(bridge.id, WebSocketState.DISCONNECTED)
                if (!session.manualDisconnectRequested) {
                    scheduleReconnect(appCtx, session)
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (session.webSocket !== webSocket) return
                Log.e(TAG, "WebSocket failure for ${bridge.name}: ${t.message}", t)
                val bodyStr = try {
                    response?.body?.string()?.trim()
                } catch (_: Exception) {
                    null
                }
                val details = if (!bodyStr.isNullOrBlank()) {
                    "${t.message ?: "Network error"} | Server Response Body: $bodyStr"
                } else {
                    t.message ?: "Network error"
                }
                XIntentLogManager.addLog("[WebSocket 🔴 ${bridge.name}] Connection failed: $details")
                session.webSocket = null
                updateBridgeState(bridge.id, WebSocketState.ERROR)
                if (!session.manualDisconnectRequested) {
                    scheduleReconnect(appCtx, session)
                }
            }
        })
        session.webSocket = ws
    }

    fun disconnectBridge(context: Context? = null, bridgeId: String) {
        val session = sessions[bridgeId] ?: return
        session.manualDisconnectRequested = true
        session.reconnectJob?.cancel()
        session.reconnectJob = null
        session.reconnectAttempt = 0
        XIntentLogManager.addLog("[WebSocket ⏹ ${session.bridge.name}] Disconnecting...")
        val ws = session.webSocket
        session.webSocket = null
        ws?.let {
            if (context != null) {
                sendBridgeDeadvertise(context, it, session.bridge.name)
            }
            it.close(1000, "User requested disconnect")
        }
        updateBridgeState(bridgeId, WebSocketState.DISCONNECTED)
    }

    fun removeBridgeSession(context: Context? = null, bridgeId: String) {
        disconnectBridge(context, bridgeId)
        sessions.remove(bridgeId)
        notifyStateChanged()
    }

    fun connectAllBridges(
        context: Context,
        onRawBytesReceived: (BridgeConfig, WebSocket, ByteArray, Context) -> Unit,
    ) {
        val activeBridges = XIntentPreferences.getActiveBridges(context.applicationContext)
        for (bridge in activeBridges) {
            connectBridge(context.applicationContext, bridge, onRawBytesReceived)
        }
    }

    fun disconnectAllBridges(context: Context? = null) {
        val ids = sessions.keys.toList()
        for (id in ids) {
            disconnectBridge(context, id)
        }
    }

    fun connectWebSocket(
        context: Context,
        onRawBytesReceived: (WebSocket, ByteArray, Context) -> Unit,
    ) {
        connectAllBridges(context) { _, ws, bytes, ctx ->
            onRawBytesReceived(ws, bytes, ctx)
        }
    }

    fun disconnectWebSocket(context: Context? = null) {
        disconnectAllBridges(context)
    }
}
