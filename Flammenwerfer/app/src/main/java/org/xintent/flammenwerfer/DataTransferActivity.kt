package org.xintent.flammenwerfer

import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.xintent.flammenwerfer.core.XIntentLogManager
import org.xintent.flammenwerfer.ui.theme.FlammenwerferTheme
import java.io.File

class DataTransferActivity : ComponentActivity() {

    private var activeRequest by mutableStateOf<IncomingTransferRequest?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        activeRequest = IncomingTransferManager.resolveFromIntent(applicationContext, intent)
        if (activeRequest == null) {
            Toast.makeText(this, "No incoming data transfer found", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        setContent {
            FlammenwerferTheme {
                val request = activeRequest
                if (request != null) {
                    DataTransferScreen(
                        request = request,
                        onLaunchShareChooser = { chooserIntent ->
                            try {
                                startActivity(chooserIntent)
                                true
                            } catch (e: ActivityNotFoundException) {
                                Toast.makeText(this, "No app available to share this content", Toast.LENGTH_SHORT).show()
                                false
                            }
                        },
                        onClose = { finish() },
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        IncomingTransferManager.resolveFromIntent(applicationContext, intent)?.let {
            activeRequest = it
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DataTransferScreen(
    request: IncomingTransferRequest,
    onLaunchShareChooser: (Intent) -> Boolean,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    var displayName by remember(request.transferId) { mutableStateOf(request.effectiveFileName) }
    var displayMime by remember(request.transferId) { mutableStateOf(request.effectiveMimeType) }
    var displaySize by remember(request.transferId) { mutableLongStateOf(request.effectiveSizeBytes) }
    var textPreview by remember(request.transferId) { mutableStateOf(request.inlineText?.take(600)) }
    var cachedFile by remember(request.transferId) {
        mutableStateOf(request.cachedFilePath?.let { File(it) }?.takeIf { it.exists() })
    }
    var isBusy by remember(request.transferId) { mutableStateOf(false) }
    var progress by remember(request.transferId) { mutableStateOf<Float?>(null) }
    var statusMessage by remember(request.transferId) { mutableStateOf<String?>(null) }
    var errorMessage by remember(request.transferId) { mutableStateOf<String?>(null) }

    fun syncMetadataFromRequest() {
        displayName = request.effectiveFileName
        displayMime = request.effectiveMimeType
        displaySize = request.effectiveSizeBytes
    }

    suspend fun ensureMaterialized(): File? {
        cachedFile?.takeIf { it.exists() }?.let { return it }
        isBusy = true
        errorMessage = null
        statusMessage = "Downloading data from bridge..."
        progress = 0f

        val file = IncomingTransferManager.materializeTransfer(context, request) { read, total ->
            val expectedTotal = if (total > 0L) total else request.effectiveSizeBytes
            val frac = if (expectedTotal > 0L) (read.toFloat() / expectedTotal.toFloat()).coerceIn(0f, 1f) else null
            val readLabel = IncomingTransferManager.formatFileSize(read)
            val msg = if (expectedTotal > 0L) {
                val totalLabel = IncomingTransferManager.formatFileSize(expectedTotal)
                val pct = ((frac ?: 0f) * 100).toInt()
                "Downloading... $readLabel / $totalLabel ($pct%)"
            } else {
                "Downloading... $readLabel"
            }
            coroutineScope.launch(Dispatchers.Main) {
                progress = frac
                statusMessage = msg
            }
        }
        syncMetadataFromRequest()
        progress = null
        isBusy = false

        if (file == null || !file.exists()) {
            statusMessage = null
            errorMessage = "Failed to fetch transfer data from ${request.serverUrl}"
            return null
        }
        cachedFile = file
        if (textPreview.isNullOrBlank()) {
            textPreview = IncomingTransferManager.readTextPreview(request, file)
        }
        return file
    }

    LaunchedEffect(request.transferId) {
        val shouldAutoFetchPreview = cachedFile == null &&
            IncomingTransferManager.isTextMimeType(request.effectiveMimeType) &&
            (request.effectiveSizeBytes <= 65536L)
        if (shouldAutoFetchPreview) {
            ensureMaterialized()
            if (errorMessage == null) {
                statusMessage = null
            }
        }
    }

    val saveDocumentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uri = result.data?.data
        if (result.resultCode != ComponentActivity.RESULT_OK || uri == null) {
            statusMessage = "Save cancelled"
            return@rememberLauncherForActivityResult
        }
        coroutineScope.launch {
            val file = ensureMaterialized() ?: return@launch
            isBusy = true
            statusMessage = "Saving $displayName..."
            val saved = IncomingTransferManager.saveTransferToUri(context, file, uri)
            isBusy = false
            if (saved) {
                statusMessage = "Saved $displayName"
                errorMessage = null
                XIntentLogManager.addLog("[${request.intentName} 💾] Saved $displayName to Android storage")
                Toast.makeText(context, "Saved $displayName", Toast.LENGTH_SHORT).show()
                onClose()
            } else {
                statusMessage = null
                errorMessage = "Failed to write $displayName to chosen location"
            }
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("Incoming Data Transfer", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(
                            request.intentName,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    titleContentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ),
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            TransferSummaryCard(
                fileName = displayName,
                mimeType = displayMime,
                sizeBytes = displaySize,
                dataBlobHex = request.dataBlobHex,
                textPreview = textPreview,
            )

            if (isBusy || statusMessage != null || errorMessage != null) {
                TransferStatusCard(
                    isBusy = isBusy,
                    progress = progress,
                    statusMessage = statusMessage,
                    errorMessage = errorMessage,
                )
            }

            Text(
                text = "Choose an action:",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
            )

            Button(
                onClick = {
                    coroutineScope.launch {
                        val file = ensureMaterialized() ?: return@launch
                        cachedFile = file
                        statusMessage = "Choose where to save $displayName..."
                        try {
                            saveDocumentLauncher.launch(IncomingTransferManager.buildCreateDocumentIntent(request))
                        } catch (e: Exception) {
                            statusMessage = null
                            errorMessage = "Unable to open Android file saver: ${e.message}"
                        }
                    }
                },
                enabled = !isBusy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save")
            }

            Button(
                onClick = {
                    coroutineScope.launch {
                        val file = ensureMaterialized() ?: return@launch
                        val chooserIntent = IncomingTransferManager.buildShareChooserIntent(context, request, file)
                        statusMessage = "Sharing $displayName..."
                        XIntentLogManager.addLog("[${request.intentName} 📤] Opening Android share sheet for $displayName")
                        if (!onLaunchShareChooser(chooserIntent)) {
                            statusMessage = null
                            errorMessage = "No Android share handler available"
                        }
                    }
                },
                enabled = !isBusy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Share")
            }

            Button(
                onClick = {
                    coroutineScope.launch {
                        val file = ensureMaterialized() ?: return@launch
                        try {
                            val summary = IncomingTransferManager.copyTransferToClipboard(context, request, file)
                            statusMessage = summary
                            errorMessage = null
                            Toast.makeText(context, summary, Toast.LENGTH_SHORT).show()
                        } catch (e: Exception) {
                            statusMessage = null
                            errorMessage = "Failed to copy to clipboard: ${e.message}"
                        }
                    }
                },
                enabled = !isBusy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Copy")
            }

            OutlinedButton(
                onClick = {
                    coroutineScope.launch {
                        IncomingTransferManager.dismissTransfer(context, request)
                        onClose()
                    }
                },
                enabled = !isBusy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Dismiss")
            }
        }
    }
}

@Composable
private fun TransferSummaryCard(
    fileName: String,
    mimeType: String,
    sizeBytes: Long,
    dataBlobHex: String?,
    textPreview: String?,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(fileName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Type: $mimeType", style = MaterialTheme.typography.bodySmall)
                val sizeLabel = IncomingTransferManager.formatFileSize(sizeBytes)
                if (sizeLabel.isNotBlank()) {
                    Text(sizeLabel, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                }
            }
            if (!dataBlobHex.isNullOrBlank()) {
                Text(
                    "XBlob: $dataBlobHex",
                    style = MaterialTheme.typography.labelSmall,
                    fontFamily = FontFamily.Monospace,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (!textPreview.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(4.dp))
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                ) {
                    Text(
                        text = textPreview,
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.padding(10.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun TransferStatusCard(
    isBusy: Boolean,
    progress: Float?,
    statusMessage: String?,
    errorMessage: String?,
) {
    val containerColor = if (errorMessage != null) {
        MaterialTheme.colorScheme.errorContainer
    } else {
        MaterialTheme.colorScheme.secondaryContainer
    }
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = containerColor),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (isBusy) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                    Spacer(modifier = Modifier.width(10.dp))
                }
                Text(
                    text = errorMessage ?: statusMessage.orEmpty(),
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (errorMessage != null) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onSecondaryContainer,
                )
            }
            if (isBusy) {
                if (progress != null) {
                    LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
                } else {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }
}
