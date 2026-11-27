package org.xintent.flammenwerfer

import android.Manifest
import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Build
import android.text.Editable
import android.text.TextWatcher
import android.view.ActionMode
import android.view.Gravity
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import android.widget.EditText
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.net.XIntentTransport

class BracketAwareProcessTextEditText(context: Context) : EditText(context) {
    fun expandBracketSelectionIfNeeded() {
        val current = text?.toString() ?: return
        if (current.isEmpty()) return
        var selStart = selectionStart.coerceIn(0, current.length)
        var selEnd = selectionEnd.coerceIn(0, current.length)
        if (selStart > selEnd) {
            val tmp = selStart
            selStart = selEnd
            selEnd = tmp
        }
        var openIdx = current.lastIndexOf('[', selStart)
        var closeIdx = current.indexOf(']', (selEnd - 1).coerceAtLeast(0))
        if (openIdx == -1 || closeIdx == -1 || openIdx >= closeIdx) {
            openIdx = current.indexOf('[')
            closeIdx = if (openIdx != -1) current.indexOf(']', openIdx + 1) else -1
        }
        if (openIdx != -1 && closeIdx != -1 && openIdx < closeIdx) {
            val insideNoNested = !current.substring(openIdx + 1, closeIdx).contains('[')
            if (insideNoNested) {
                if (selStart != openIdx || selEnd != closeIdx + 1) {
                    setSelection(openIdx, closeIdx + 1)
                }
                (context as? MainActivity)?.let {
                    it.lastSelectedStart = openIdx
                    it.lastSelectedEnd = closeIdx + 1
                }
            }
        }
    }

    private fun currentSelectedSpanText(): String {
        expandBracketSelectionIfNeeded()
        val current = text?.toString().orEmpty()
        if (current.isEmpty()) return ""
        val activity = context as? MainActivity
        var s = minOf(selectionStart, selectionEnd)
        var e = maxOf(selectionStart, selectionEnd)
        if (s < 0 || e <= s) {
            s = activity?.lastSelectedStart ?: 0
            e = activity?.lastSelectedEnd ?: current.length
        }
        s = s.coerceIn(0, current.length)
        e = e.coerceIn(s, current.length)
        return if (s < e) current.substring(s, e) else current
    }

    private fun ensureProcessTextMenuItems(mode: ActionMode?, menu: Menu?) {
        if (menu == null) return
        expandBracketSelectionIfNeeded()
        val pm = context.packageManager
        val baseIntent = Intent(Intent.ACTION_PROCESS_TEXT).setType("text/plain")
        val resolveInfos = pm.queryIntentActivities(baseIntent, 0)
        val existingTitles = mutableSetOf<String>()
        for (i in 0 until menu.size()) {
            val item = menu.getItem(i)
            val title = item.title?.toString().orEmpty()
            existingTitles.add(title)
            if (title.startsWith("XIntent Action")) {
                item.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
            }
        }
        var orderOffset = 1
        for (info in resolveInfos) {
            val label = info.loadLabel(pm)?.toString().orEmpty()
            if (label.isNotBlank() && !existingTitles.contains(label)) {
                val itemOrder = if (label == "XIntent Action 2") 0 else orderOffset++
                val added = menu.add(Menu.NONE, Menu.NONE, itemOrder, label)
                added.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
                added.setOnMenuItemClickListener {
                    val selected = currentSelectedSpanText()
                    if (selected.isNotBlank()) {
                        val processIntent = Intent(Intent.ACTION_PROCESS_TEXT).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_PROCESS_TEXT, selected)
                            putExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, false)
                            component = ComponentName(info.activityInfo.packageName, info.activityInfo.name)
                        }
                        @Suppress("DEPRECATION")
                        (context as? MainActivity)?.startActivityForResult(
                            processIntent,
                            MainActivity.PROCESS_TEXT_REQUEST_CODE,
                        )
                    }
                    mode?.finish()
                    true
                }
            }
        }
    }

    private fun wrapActionModeCallback(delegate: ActionMode.Callback?): ActionMode.Callback? {
        if (delegate == null) return null
        return object : ActionMode.Callback2() {
            override fun onCreateActionMode(mode: ActionMode?, menu: Menu?): Boolean {
                expandBracketSelectionIfNeeded()
                val res = delegate.onCreateActionMode(mode, menu)
                ensureProcessTextMenuItems(mode, menu)
                return res
            }

            override fun onPrepareActionMode(mode: ActionMode?, menu: Menu?): Boolean {
                expandBracketSelectionIfNeeded()
                val res = delegate.onPrepareActionMode(mode, menu)
                ensureProcessTextMenuItems(mode, menu)
                return res
            }

            override fun onActionItemClicked(mode: ActionMode?, item: MenuItem?): Boolean {
                expandBracketSelectionIfNeeded()
                val title = item?.title?.toString().orEmpty()
                if (title.startsWith("XIntent Action")) {
                    val selected = currentSelectedSpanText()
                    val intent = item?.intent
                    if (intent != null && selected.isNotBlank()) {
                        intent.putExtra(Intent.EXTRA_PROCESS_TEXT, selected)
                        intent.putExtra(Intent.EXTRA_PROCESS_TEXT_READONLY, false)
                    }
                }
                return delegate.onActionItemClicked(mode, item)
            }

            override fun onDestroyActionMode(mode: ActionMode?) {
                delegate.onDestroyActionMode(mode)
            }

            override fun onGetContentRect(mode: ActionMode?, view: View?, outRect: Rect?) {
                if (delegate is ActionMode.Callback2) {
                    delegate.onGetContentRect(mode, view, outRect)
                } else {
                    super.onGetContentRect(mode, view, outRect)
                }
            }
        }
    }

    override fun onSelectionChanged(selStart: Int, selEnd: Int) {
        super.onSelectionChanged(selStart, selEnd)
        if (selStart != selEnd) {
            (context as? MainActivity)?.let {
                it.lastSelectedStart = minOf(selStart, selEnd)
                it.lastSelectedEnd = maxOf(selStart, selEnd)
            }
        }
    }

    override fun onTouchEvent(event: MotionEvent?): Boolean {
        val handled = super.onTouchEvent(event)
        if (event?.actionMasked == MotionEvent.ACTION_UP) {
            expandBracketSelectionIfNeeded()
        }
        return handled
    }

    override fun performLongClick(): Boolean {
        if (!hasFocus()) requestFocus()
        expandBracketSelectionIfNeeded()
        val handled = super.performLongClick()
        expandBracketSelectionIfNeeded()
        return handled
    }

    override fun startActionMode(callback: ActionMode.Callback?, type: Int): ActionMode? {
        expandBracketSelectionIfNeeded()
        return super.startActionMode(wrapActionModeCallback(callback), type)
    }

    override fun startActionMode(callback: ActionMode.Callback?): ActionMode? {
        expandBracketSelectionIfNeeded()
        return super.startActionMode(wrapActionModeCallback(callback))
    }
}

@Composable
fun ProcessTextScratchpadSection(
    testText: String,
    onTestTextChange: (String) -> Unit,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    DisposableEffect(context) {
        val activity = context as? MainActivity
        activity?.onProcessTextReplaced = { updated ->
            onTestTextChange(updated)
        }
        onDispose {
            if (activity?.onProcessTextReplaced != null) {
                activity.onProcessTextReplaced = null
            }
        }
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("📖 Long-Tap PROCESS_TEXT Textbox (Action 1 / 2 / 3)", style = MaterialTheme.typography.titleSmall)
            AndroidView(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 72.dp),
                factory = { ctx ->
                    BracketAwareProcessTextEditText(ctx).apply {
                        id = android.R.id.edit
                        tag = "process_text_edit_box"
                        gravity = Gravity.TOP or Gravity.START
                        minLines = 2
                        textSize = 15f
                        setText(testText)
                        (ctx as? MainActivity)?.processTextEditBox = this
                        addTextChangedListener(object : TextWatcher {
                            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                            override fun afterTextChanged(s: Editable?) {
                                val updated = s?.toString().orEmpty()
                                onTestTextChange(updated)
                            }
                        })
                    }
                },
                update = { editText ->
                    val current = editText.text?.toString().orEmpty()
                    if (current != testText) {
                        val selStart = editText.selectionStart
                        val selEnd = editText.selectionEnd
                        editText.setText(testText)
                        if (selStart in 0..testText.length && selEnd in 0..testText.length) {
                            editText.setSelection(selStart, selEnd)
                        }
                    }
                },
            )
        }
    }
}

@Composable
fun RoutingModeSelector(
    title: String,
    currentMode: String,
    localOption: String,
    normalOption: String,
    remoteOption: String,
    onModeSelected: (String) -> Unit,
) {
    val isLocal = currentMode.contains("Local", ignoreCase = true)
    val isRemote = currentMode.contains("Remote", ignoreCase = true)
    val isNormal = !isLocal && !isRemote

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.primary,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            RoutingOptionButton("Local", isLocal, Modifier.weight(1f)) { onModeSelected(localOption) }
            RoutingOptionButton("Normal", isNormal, Modifier.weight(1f)) { onModeSelected(normalOption) }
            RoutingOptionButton("Remote", isRemote, Modifier.weight(1f)) { onModeSelected(remoteOption) }
        }
    }
}

@Composable
private fun RoutingOptionButton(
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val container = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant
    val content = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
    Button(
        onClick = onClick,
        colors = ButtonDefaults.buttonColors(containerColor = container, contentColor = content),
        modifier = modifier,
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun TransportStatusSection(
    context: Context,
    webSocketState: XIntentTransport.WebSocketState,
    udpState: XIntentTransport.UdpState,
) {
    val hostPort = XIntentPreferences.getServerUrl(context).removePrefix("http://").removePrefix("https://")
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("⚡ Remote Intents WebSocket Connection", style = MaterialTheme.typography.titleSmall)
            val (statusText, btnText) = when (webSocketState) {
                XIntentTransport.WebSocketState.CONNECTED ->
                    "🟢 Connected to Remote Intents (ws://$hostPort/ws)" to "Disconnect WebSocket"
                XIntentTransport.WebSocketState.CONNECTING ->
                    "🟡 Connecting to ws://$hostPort/ws..." to "Connecting..."
                XIntentTransport.WebSocketState.ERROR ->
                    "🔴 Connection Error / Re-trying..." to "Retry WebSocket Connect"
                XIntentTransport.WebSocketState.DISCONNECTED ->
                    "⚪ Disconnected from Remote Intents (Zero Active WebSockets)" to "Connect Remote Intents (WebSocket)"
            }
            val btnColor = when (webSocketState) {
                XIntentTransport.WebSocketState.CONNECTED -> MaterialTheme.colorScheme.error
                XIntentTransport.WebSocketState.CONNECTING -> MaterialTheme.colorScheme.secondary
                else -> MaterialTheme.colorScheme.primary
            }
            Text(statusText, style = MaterialTheme.typography.bodySmall)
            Button(
                onClick = { toggleWebSocketConnection(context, webSocketState) },
                colors = ButtonDefaults.buttonColors(containerColor = btnColor),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(btnText)
            }
        }
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("📻 UDP On-Demand Wake-Up Listener", style = MaterialTheme.typography.titleSmall)
            val currentPort = XIntentPreferences.getUdpPort(context)
            val udpStatusText = when (udpState) {
                XIntentTransport.UdpState.LISTENING ->
                    "🟢 Listening for UDP wake-up pings on port $currentPort (Zero active WebSockets when idle)"
                XIntentTransport.UdpState.ERROR -> "🔴 UDP Listener Error on port $currentPort"
                XIntentTransport.UdpState.DISCONNECTED -> "⚪ UDP Wake Listener Disconnected"
            }
            Text(udpStatusText, style = MaterialTheme.typography.bodySmall)
            val isListening = udpState == XIntentTransport.UdpState.LISTENING
            Button(
                onClick = {
                    if (isListening) XIntentTransport.stopUdpWakeListener() else XIntentClient.startUdpWakeListener(context)
                },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (isListening) "Stop UDP Wake Listener" else "Start UDP Wake Listener")
            }
        }
    }
}

private fun toggleWebSocketConnection(context: Context, state: XIntentTransport.WebSocketState) {
    if (state == XIntentTransport.WebSocketState.CONNECTED || state == XIntentTransport.WebSocketState.CONNECTING) {
        XIntentTransport.disconnectWebSocket(context)
    } else {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            (context as? Activity)?.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 102)
        }
        XIntentClient.connectWebSocket(context)
    }
}

@Composable
fun WebCardsSection(
    discoveredAppCards: List<XIntentClient.AppCardModel>,
    cardAppInput: String,
    onCardAppChange: (String) -> Unit,
    cardNameInput: String,
    onCardNameChange: (String) -> Unit,
    onLaunchCard: (String, String) -> Unit,
) {
    Text("Desktop Web Cards", style = MaterialTheme.typography.titleMedium)
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Discovered Web Cards (/api/tags)", style = MaterialTheme.typography.titleSmall)
            if (discoveredAppCards.isNotEmpty()) {
                discoveredAppCards.forEach { appCard ->
                    DiscoveredAppCardItem(appCard, onLaunchCard)
                }
            } else {
                Text(
                    "No cards discovered yet. Tap 'Fetch /api/tags' to populate available desktop cards.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text("Manual Card Launcher", style = MaterialTheme.typography.labelLarge)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = cardAppInput,
                    onValueChange = onCardAppChange,
                    label = { Text("App Name") },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                )
                OutlinedTextField(
                    value = cardNameInput,
                    onValueChange = onCardNameChange,
                    label = { Text("Card") },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                )
            }
            val resolvedApp = cardAppInput.ifBlank { "intent-test-card" }
            val resolvedCard = cardNameInput.ifBlank { "index" }
            Button(
                onClick = { onLaunchCard(resolvedApp, resolvedCard) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Render Web Card ($resolvedApp)")
            }
        }
    }
}

@Composable
private fun DiscoveredAppCardItem(
    appCard: XIntentClient.AppCardModel,
    onLaunchCard: (String, String) -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(modifier = Modifier.padding(10.dp)) {
            Text(appCard.appName, style = MaterialTheme.typography.titleSmall)
            if (appCard.description.isNotBlank()) {
                Text(appCard.description, style = MaterialTheme.typography.bodySmall)
            }
            Spacer(modifier = Modifier.height(6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                appCard.cards.forEach { cardName ->
                    Button(onClick = { onLaunchCard(appCard.appId, cardName) }) {
                        Text("Launch '$cardName'")
                    }
                }
            }
        }
    }
}

@Composable
fun TestIntentForwardingSection(
    context: Context,
    coroutineScope: CoroutineScope,
    testText: String,
    onTestTextChange: (String) -> Unit,
    canReplace: Boolean,
    onCanReplaceChange: (Boolean) -> Unit,
    action1App: String,
    action2App: String,
    action3App: String,
    ttsTargetApp: String,
    peerHost: String,
    onPeerHostChange: (String) -> Unit,
    isSending: Boolean,
    onSendingChange: (Boolean) -> Unit,
) {
    fun runAsyncIntent(block: suspend () -> Unit) {
        onSendingChange(true)
        coroutineScope.launch {
            block()
            onSendingChange(false)
        }
    }

    fun sendTextIntent(targetApp: String) {
        if (testText.isBlank()) return
        runAsyncIntent {
            val res = XIntentDispatcher.sendTextProcessIntent(
                context = context,
                text = testText,
                targetApp = targetApp,
                canReplace = canReplace,
            )
            if (canReplace && res.replacementText.isNotBlank()) {
                onTestTextChange(res.replacementText)
            }
        }
    }

    Text("Test Intent Forwarding", style = MaterialTheme.typography.titleMedium)
    OutlinedTextField(
        value = testText,
        onValueChange = onTestTextChange,
        label = { Text("Test Text") },
        modifier = Modifier.fillMaxWidth(),
        minLines = 2,
    )
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Checkbox(checked = canReplace, onCheckedChange = onCanReplaceChange)
        Text("Request Text Replacement (replace: true, Accept: *)", style = MaterialTheme.typography.bodyMedium)
    }

    val app1 = action1App.ifBlank { "cool-clips" }
    val app2 = action2App.ifBlank { "cool-bible" }
    val app3 = action3App.ifBlank { "cool-clips" }
    val ttsApp = ttsTargetApp.ifBlank { "cool-tts" }

    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = { sendTextIntent(action1App) }, enabled = !isSending && action1App.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
            Text("XIntent Action 1 (--app $app1)")
        }
        Button(onClick = { sendTextIntent(action2App) }, enabled = !isSending && action2App.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
            Text("XIntent Action 2 (--app $app2)")
        }
        Button(onClick = { sendTextIntent(action3App) }, enabled = !isSending && action3App.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
            Text("XIntent Action 3 (--app $app3)")
        }
        Button(
            onClick = {
                runAsyncIntent { XIntentDispatcher.sendTextToSpeechIntent(context = context, text = testText, targetApp = ttsApp) }
            },
            enabled = !isSending && testText.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Test ui.TextToSpeech Intent (--app $ttsApp)")
        }
        Button(
            onClick = {
                runAsyncIntent {
                    val bytes = testText.toByteArray(Charsets.UTF_8)
                    XIntentDispatcher.sendSendToIntent(context, "test_note.txt", "text/plain", bytes.size.toLong(), "text", testText, app1)
                }
            },
            enabled = !isSending && testText.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Test fs.SendTo Blob Intent (--app $app1)")
        }
    }

    Text("Bridge Peering (bridge.Peer / bridge.Unpeer)", style = MaterialTheme.typography.titleMedium)
    OutlinedTextField(
        value = peerHost,
        onValueChange = onPeerHostChange,
        label = { Text("Peer Host (e.g. user-laptop:12346)") },
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
    )
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(
            onClick = {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                ) {
                    (context as? Activity)?.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 102)
                }
                runAsyncIntent { XIntentDispatcher.sendBridgePeerIntent(context, peerHost) }
            },
            enabled = !isSending && peerHost.isNotBlank(),
            modifier = Modifier.weight(1f),
        ) {
            Text("Send bridge.Peer")
        }
        Button(
            onClick = { runAsyncIntent { XIntentDispatcher.sendBridgeUnpeerIntent(context, peerHost) } },
            enabled = !isSending && peerHost.isNotBlank(),
            modifier = Modifier.weight(1f),
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
        ) {
            Text("Send bridge.Unpeer")
        }
    }
}
