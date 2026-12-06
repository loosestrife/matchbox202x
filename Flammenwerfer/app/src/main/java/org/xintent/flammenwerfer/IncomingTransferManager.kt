package org.xintent.flammenwerfer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.text.Html
import android.util.Base64
import android.util.Log
import android.webkit.MimeTypeMap
import androidx.core.app.NotificationCompat
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.core.XIntentLogManager
import org.xintent.flammenwerfer.protocol.XIntentProtocolParser
import org.xintent.flammenwerfer.storage.XIntentBlobClient
import java.io.File
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

data class IncomingTransferRequest(
    val transferId: String,
    val notificationId: Int,
    val intentName: String,
    val fileName: String,
    val hasExplicitFileName: Boolean,
    val mimeType: String,
    val sizeBytes: Long,
    val dataBlobId: Long?,
    val dataBlobHex: String?,
    val inlineText: String?,
    val inlineBytes: ByteArray?,
    val serverUrl: String,
    val receivedAtMs: Long = System.currentTimeMillis(),
    @Volatile var cachedFilePath: String? = null,
    @Volatile var resolvedFileName: String? = null,
    @Volatile var resolvedMimeType: String? = null,
    @Volatile var resolvedSizeBytes: Long = sizeBytes,
    @Volatile var unlinkedRemoteBlob: Boolean = false,
) {
    val effectiveFileName: String
        get() = resolvedFileName?.takeIf { it.isNotBlank() } ?: fileName

    val effectiveMimeType: String
        get() = resolvedMimeType?.takeIf { it.isNotBlank() } ?: mimeType

    val effectiveSizeBytes: Long
        get() = if (resolvedSizeBytes > 0L) resolvedSizeBytes else sizeBytes
}

object IncomingTransferManager {
    private const val TAG = "IncomingTransferManager"
    const val CHANNEL_ID = "flammenwerfer_data_transfer_channel"
    private const val CACHE_SUBDIR = "incoming_transfers"
    private const val MAX_CACHED_DIRS = 20
    private const val MAX_CLIPBOARD_TEXT_BYTES = 512 * 1024L
    private const val MAX_PURE_TEXT_SHARE_BYTES = 100 * 1024L

    const val EXTRA_TRANSFER_ID = "extra_transfer_id"
    const val EXTRA_NOTIFICATION_ID = "extra_notification_id"
    const val EXTRA_INTENT_NAME = "extra_intent_name"
    const val EXTRA_FILE_NAME = "extra_file_name"
    const val EXTRA_HAS_EXPLICIT_NAME = "extra_has_explicit_name"
    const val EXTRA_MIME_TYPE = "extra_mime_type"
    const val EXTRA_SIZE_BYTES = "extra_size_bytes"
    const val EXTRA_DATA_BLOB_HEX = "extra_data_blob_hex"
    const val EXTRA_INLINE_TEXT = "extra_inline_text"
    const val EXTRA_SERVER_URL = "extra_server_url"

    private val notificationIdSeq = AtomicInteger(2000)
    private val pendingTransfers = ConcurrentHashMap<String, IncomingTransferRequest>()

    fun sanitizeFileName(rawName: String?, fallback: String): String {
        val cleaned = rawName.orEmpty()
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("""[\u0000-\u001F:*?"<>|]"""), "_")
            .trim()
            .trimStart('.')
        return cleaned.ifBlank { fallback }
    }

    fun inferDefaultFileName(intentName: String, mimeType: String): String {
        val cleanMime = XIntentBlobClient.normalizeMimeType(mimeType)
        val base = if (intentName == "ui.Copy") "clipboard" else "transfer"
        val ext = when (cleanMime) {
            "text/plain" -> "txt"
            "text/html" -> "html"
            "text/markdown" -> "md"
            "text/csv" -> "csv"
            "application/json" -> "json"
            "application/pdf" -> "pdf"
            "image/png" -> "png"
            "image/jpeg" -> "jpg"
            "image/webp" -> "webp"
            "image/gif" -> "gif"
            "image/svg+xml" -> "svg"
            "audio/mpeg" -> "mp3"
            "audio/wav", "audio/x-wav" -> "wav"
            "audio/ogg" -> "ogg"
            "video/mp4" -> "mp4"
            "video/webm" -> "webm"
            else -> try {
                MimeTypeMap.getSingleton()?.getExtensionFromMimeType(cleanMime)
            } catch (_: Throwable) {
                null
            }
        }
        return if (!ext.isNullOrBlank()) "$base.$ext" else "$base.bin"
    }

    fun isTextMimeType(mimeType: String): Boolean {
        val clean = XIntentBlobClient.normalizeMimeType(mimeType)
        return clean.startsWith("text/") ||
            clean == "application/json" ||
            clean == "application/xml" ||
            clean == "application/javascript" ||
            clean == "application/xhtml+xml"
    }

    fun formatFileSize(sizeBytes: Long): String {
        if (sizeBytes <= 0L) return ""
        return when {
            sizeBytes < 1024L -> "$sizeBytes B"
            sizeBytes < 1024L * 1024L -> String.format(Locale.US, "%.1f KB", sizeBytes / 1024.0)
            sizeBytes < 1024L * 1024L * 1024L -> String.format(Locale.US, "%.1f MB", sizeBytes / (1024.0 * 1024.0))
            else -> String.format(Locale.US, "%.2f GB", sizeBytes / (1024.0 * 1024.0 * 1024.0))
        }
    }

    fun parseIncomingTransferJson(
        intentName: String,
        json: JSONObject,
        serverUrl: String,
        transferId: String = UUID.randomUUID().toString(),
        notificationId: Int = notificationIdSeq.incrementAndGet(),
    ): IncomingTransferRequest {
        val blobObj = json.optJSONObject("blob")
        val rawBlobRef: Any? = json.opt("dataBlob")
            ?: json.opt("data_blob")
            ?: json.opt("blobId")
            ?: json.opt("blob").takeUnless { it is JSONObject }
        val dataBlobId = XIntentProtocolParser.parseBlobId(rawBlobRef)
        val dataBlobHex = dataBlobId?.let { XIntentProtocolParser.formatBlobIdHex(it) }

        val rawDataType = json.optString("dataType", json.optString("_dataType", ""))
            .ifBlank { blobObj?.optString("_dataType", blobObj.optString("dataType", "")) ?: "" }
            .trim()
            .lowercase(Locale.US)

        val rawText = json.optString("text", "")
            .ifBlank {
                if (rawDataType != "base64") {
                    json.optString("data", "").ifBlank { blobObj?.optString("data", "") ?: "" }
                } else ""
            }
        val rawBase64 = if (rawDataType == "base64") {
            json.optString("data", "").ifBlank { blobObj?.optString("data", "") ?: "" }
        } else ""

        val inlineBytes: ByteArray? = when {
            rawBase64.isNotBlank() -> try {
                Base64.decode(rawBase64, Base64.DEFAULT)
            } catch (_: Throwable) {
                null
            }
            rawText.isNotEmpty() -> rawText.toByteArray(Charsets.UTF_8)
            else -> null
        }
        val inlineText: String? = rawText.takeIf { it.isNotEmpty() }

        val rawMime = json.optString("mimeType", "")
            .ifBlank { json.optString("type", "") }
            .ifBlank { json.optString("contentType", "") }
            .ifBlank { blobObj?.optString("type", "") ?: "" }
        val normalizedMime = XIntentBlobClient.normalizeMimeType(rawMime).ifBlank {
            when {
                inlineText != null -> "text/plain"
                intentName == "ui.Copy" && dataBlobId == null -> "text/plain"
                else -> "application/octet-stream"
            }
        }

        val rawExplicitName = json.optString("name", "")
            .ifBlank { json.optString("fileName", "") }
            .ifBlank { json.optString("title", "") }
            .ifBlank { blobObj?.optString("name", "") ?: "" }
            .trim()
        val hasExplicitName = rawExplicitName.isNotBlank()
        val defaultName = inferDefaultFileName(intentName, normalizedMime)
        val fileName = sanitizeFileName(rawExplicitName, defaultName)

        val declaredSize = json.optLong("size", blobObj?.optLong("size", -1L) ?: -1L)
        val sizeBytes = when {
            declaredSize > 0L -> declaredSize
            inlineBytes != null -> inlineBytes.size.toLong()
            else -> -1L
        }

        return IncomingTransferRequest(
            transferId = transferId,
            notificationId = notificationId,
            intentName = intentName,
            fileName = fileName,
            hasExplicitFileName = hasExplicitName,
            mimeType = normalizedMime,
            sizeBytes = sizeBytes,
            dataBlobId = dataBlobId,
            dataBlobHex = dataBlobHex,
            inlineText = inlineText,
            inlineBytes = inlineBytes,
            serverUrl = serverUrl,
        )
    }

    fun enqueueIncomingTransfer(
        context: Context,
        intentName: String,
        json: JSONObject,
        serverUrl: String? = null,
    ): IncomingTransferRequest {
        val resolvedUrl = serverUrl?.trim()?.removeSuffix("/")?.takeIf { it.isNotBlank() }
            ?: XIntentPreferences.getServerUrl(context)
        val request = parseIncomingTransferJson(intentName, json, resolvedUrl)
        pendingTransfers[request.transferId] = request
        return request
    }

    fun getTransfer(transferId: String?): IncomingTransferRequest? =
        if (transferId.isNullOrBlank()) null else pendingTransfers[transferId]

    fun getPendingTransfers(): List<IncomingTransferRequest> =
        pendingTransfers.values.sortedByDescending { it.receivedAtMs }

    fun buildActivityIntent(context: Context, request: IncomingTransferRequest): Intent {
        return Intent(context, DataTransferActivity::class.java).apply {
            data = Uri.parse("xintent://transfer/${request.transferId}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra(EXTRA_TRANSFER_ID, request.transferId)
            putExtra(EXTRA_NOTIFICATION_ID, request.notificationId)
            putExtra(EXTRA_INTENT_NAME, request.intentName)
            putExtra(EXTRA_FILE_NAME, request.fileName)
            putExtra(EXTRA_HAS_EXPLICIT_NAME, request.hasExplicitFileName)
            putExtra(EXTRA_MIME_TYPE, request.mimeType)
            putExtra(EXTRA_SIZE_BYTES, request.sizeBytes)
            if (!request.dataBlobHex.isNullOrBlank()) putExtra(EXTRA_DATA_BLOB_HEX, request.dataBlobHex)
            if (!request.inlineText.isNullOrEmpty() && request.inlineText.length <= 64 * 1024) {
                putExtra(EXTRA_INLINE_TEXT, request.inlineText)
            }
            putExtra(EXTRA_SERVER_URL, request.serverUrl)
        }
    }

    fun resolveFromIntent(context: Context, intent: Intent?): IncomingTransferRequest? {
        if (intent == null) return null
        val id = intent.getStringExtra(EXTRA_TRANSFER_ID)
        getTransfer(id)?.let { return it }

        val intentName = intent.getStringExtra(EXTRA_INTENT_NAME) ?: return null
        val blobHex = intent.getStringExtra(EXTRA_DATA_BLOB_HEX)
        val blobId = XIntentProtocolParser.parseBlobId(blobHex)
        val inlineText = intent.getStringExtra(EXTRA_INLINE_TEXT)
        val mimeType = intent.getStringExtra(EXTRA_MIME_TYPE) ?: "application/octet-stream"
        val fileName = intent.getStringExtra(EXTRA_FILE_NAME) ?: inferDefaultFileName(intentName, mimeType)
        val reconstructed = IncomingTransferRequest(
            transferId = id ?: UUID.randomUUID().toString(),
            notificationId = intent.getIntExtra(EXTRA_NOTIFICATION_ID, notificationIdSeq.incrementAndGet()),
            intentName = intentName,
            fileName = fileName,
            hasExplicitFileName = intent.getBooleanExtra(EXTRA_HAS_EXPLICIT_NAME, false),
            mimeType = mimeType,
            sizeBytes = intent.getLongExtra(EXTRA_SIZE_BYTES, -1L),
            dataBlobId = blobId,
            dataBlobHex = blobHex,
            inlineText = inlineText,
            inlineBytes = inlineText?.toByteArray(Charsets.UTF_8),
            serverUrl = intent.getStringExtra(EXTRA_SERVER_URL) ?: XIntentPreferences.getServerUrl(context),
        )
        pendingTransfers[reconstructed.transferId] = reconstructed
        return reconstructed
    }

    fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Incoming Data Transfers",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Notifications for incoming ui.Copy and fs.SendTo data transfer requests"
            }
            val manager = context.getSystemService(NotificationManager::class.java)
            manager?.createNotificationChannel(channel)
        }
    }

    fun showTransferNotification(context: Context, request: IncomingTransferRequest): Boolean {
        ensureNotificationChannel(context)
        val tapIntent = buildActivityIntent(context, request)
        val pendingIntent = PendingIntent.getActivity(
            context,
            request.notificationId,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val sizeLabel = formatFileSize(request.effectiveSizeBytes)
        val detailsPart = buildString {
            val preview = request.inlineText?.replace('\n', ' ')?.trim()?.take(60)
            if (!request.hasExplicitFileName && !preview.isNullOrBlank()) {
                append("\"$preview\"")
            } else {
                append(request.effectiveFileName)
            }
            append(" (${request.effectiveMimeType}")
            if (sizeLabel.isNotBlank()) append(", $sizeLabel")
            append(") — Tap to Save, Share, or Copy")
        }

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Data transfer request (${request.intentName})")
            .setContentText(detailsPart)
            .setStyle(NotificationCompat.BigTextStyle().bigText(detailsPart))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        return try {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.notify(request.notificationId, notification)
            true
        } catch (e: SecurityException) {
            Log.w(TAG, "POST_NOTIFICATIONS permission not granted: ${e.message}")
            XIntentLogManager.addLog("[${request.intentName} ⚠️] Notification blocked (grant POST_NOTIFICATIONS permission)")
            false
        } catch (e: Exception) {
            Log.e(TAG, "Failed to post data transfer notification", e)
            XIntentLogManager.addLog("[${request.intentName} 🔴] Notification error: ${e.message}")
            false
        }
    }

    private fun pruneOldTransferCacheDirs(rootDir: File) {
        val dirs = rootDir.listFiles()?.filter { it.isDirectory }?.sortedByDescending { it.lastModified() } ?: return
        if (dirs.size <= MAX_CACHED_DIRS) return
        for (oldDir in dirs.drop(MAX_CACHED_DIRS)) {
            try {
                oldDir.deleteRecursively()
            } catch (_: Exception) {}
        }
    }

    suspend fun materializeTransfer(
        context: Context,
        request: IncomingTransferRequest,
        onProgress: ((bytesRead: Long, totalBytes: Long) -> Unit)? = null,
    ): File? = withContext(Dispatchers.IO) {
        request.cachedFilePath?.let { path ->
            val existing = File(path)
            if (existing.exists() && existing.isFile) return@withContext existing
        }

        val rootDir = File(context.cacheDir, CACHE_SUBDIR).apply { mkdirs() }
        pruneOldTransferCacheDirs(rootDir)
        val transferDir = File(rootDir, request.transferId).apply { mkdirs() }

        val blobId = request.dataBlobId
        if (blobId != null && blobId > 0L) {
            val downloaded = XIntentBlobClient.downloadXBlob(
                baseUrl = request.serverUrl,
                blobId = blobId,
                destinationDir = transferDir,
                fallbackFileName = request.effectiveFileName,
                fallbackMimeType = request.effectiveMimeType,
                onProgress = onProgress,
            )
            if (downloaded != null && downloaded.file.exists()) {
                request.cachedFilePath = downloaded.file.absolutePath
                if (!request.hasExplicitFileName && downloaded.fileName.isNotBlank()) {
                    request.resolvedFileName = downloaded.fileName
                }
                if (downloaded.mimeType.isNotBlank()) {
                    request.resolvedMimeType = downloaded.mimeType
                }
                request.resolvedSizeBytes = downloaded.sizeBytes
                unlinkRemoteBlobOnce(request)
                return@withContext downloaded.file
            }
        }

        val inlineBytes = request.inlineBytes ?: request.inlineText?.toByteArray(Charsets.UTF_8)
        if (inlineBytes != null) {
            val safeName = sanitizeFileName(request.effectiveFileName, inferDefaultFileName(request.intentName, request.effectiveMimeType))
            val outFile = File(transferDir, safeName)
            outFile.writeBytes(inlineBytes)
            request.cachedFilePath = outFile.absolutePath
            request.resolvedSizeBytes = inlineBytes.size.toLong()
            return@withContext outFile
        }
        null
    }

    fun unlinkRemoteBlobOnce(request: IncomingTransferRequest) {
        val blobId = request.dataBlobId ?: return
        if (blobId <= 0L || request.unlinkedRemoteBlob) return
        request.unlinkedRemoteBlob = true
        XIntentBlobClient.unlinkXBlob(request.serverUrl, blobId)
    }

    suspend fun readTextPreview(request: IncomingTransferRequest, file: File?, maxChars: Int = 600): String? =
        withContext(Dispatchers.IO) {
            if (!request.inlineText.isNullOrEmpty()) {
                return@withContext request.inlineText.take(maxChars)
            }
            if (file == null || !file.exists() || !isTextMimeType(request.effectiveMimeType)) {
                return@withContext null
            }
            if (file.length() > MAX_CLIPBOARD_TEXT_BYTES) return@withContext null
            try {
                file.readText(Charsets.UTF_8).take(maxChars)
            } catch (_: Exception) {
                null
            }
        }

    fun buildCreateDocumentIntent(request: IncomingTransferRequest): Intent {
        val cleanMime = XIntentBlobClient.normalizeMimeType(request.effectiveMimeType)
        val saveMime = if (cleanMime.isBlank() || cleanMime == "*/*") "application/octet-stream" else cleanMime
        return Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = saveMime
            putExtra(Intent.EXTRA_TITLE, request.effectiveFileName)
        }
    }

    suspend fun saveTransferToUri(context: Context, file: File, destinationUri: Uri): Boolean =
        withContext(Dispatchers.IO) {
            try {
                context.contentResolver.openOutputStream(destinationUri)?.use { output ->
                    file.inputStream().use { input ->
                        input.copyTo(output, bufferSize = 8192)
                    }
                    output.flush()
                } ?: return@withContext false
                true
            } catch (e: Exception) {
                Log.e(TAG, "Failed to write transfer file to $destinationUri", e)
                false
            }
        }

    fun buildShareIntent(context: Context, request: IncomingTransferRequest, file: File): Intent {
        val cleanMime = XIntentBlobClient.normalizeMimeType(request.effectiveMimeType).ifBlank { "*/*" }
        val isPureText = !request.hasExplicitFileName &&
            cleanMime == "text/plain" &&
            file.length() <= MAX_PURE_TEXT_SHARE_BYTES

        if (isPureText) {
            val text = try {
                file.readText(Charsets.UTF_8)
            } catch (_: Exception) {
                request.inlineText.orEmpty()
            }
            return Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, text)
                putExtra(Intent.EXTRA_SUBJECT, request.effectiveFileName)
            }
        }

        val contentUri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        return Intent(Intent.ACTION_SEND).apply {
            type = cleanMime
            putExtra(Intent.EXTRA_STREAM, contentUri)
            putExtra(Intent.EXTRA_SUBJECT, request.effectiveFileName)
            clipData = ClipData.newUri(context.contentResolver, request.effectiveFileName, contentUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    fun buildShareChooserIntent(context: Context, request: IncomingTransferRequest, file: File): Intent {
        val shareIntent = buildShareIntent(context, request, file)
        return Intent.createChooser(shareIntent, "Share ${request.effectiveFileName}")
    }

    suspend fun copyTransferToClipboard(
        context: Context,
        request: IncomingTransferRequest,
        file: File,
    ): String {
        val cleanMime = XIntentBlobClient.normalizeMimeType(request.effectiveMimeType)
        val label = request.effectiveFileName
        val clip: ClipData
        val summary: String

        if (isTextMimeType(cleanMime) && file.length() <= MAX_CLIPBOARD_TEXT_BYTES) {
            val text = withContext(Dispatchers.IO) { file.readText(Charsets.UTF_8) }
            clip = if (cleanMime == "text/html") {
                val plain = Html.fromHtml(text, Html.FROM_HTML_MODE_LEGACY).toString()
                ClipData.newHtmlText(label, plain, text)
            } else {
                ClipData.newPlainText(label, text)
            }
            summary = "Copied text (${text.length} chars) to Android clipboard"
        } else {
            val contentUri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            clip = ClipData.newUri(context.contentResolver, label, contentUri)
            summary = "Copied $label ($cleanMime) to Android clipboard"
        }

        withContext(Dispatchers.Main) {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(clip)
        }
        XIntentLogManager.addLog("[${request.intentName} 📋] $summary")
        return summary
    }

    suspend fun dismissTransfer(context: Context, request: IncomingTransferRequest) {
        pendingTransfers.remove(request.transferId)
        try {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.cancel(request.notificationId)
        } catch (_: Exception) {}
        withContext(Dispatchers.IO) {
            unlinkRemoteBlobOnce(request)
        }
    }
}
