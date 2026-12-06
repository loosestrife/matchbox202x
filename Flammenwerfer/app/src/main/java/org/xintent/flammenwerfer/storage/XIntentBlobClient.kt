package org.xintent.flammenwerfer.storage

import android.content.Context
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import org.json.JSONObject
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.core.XIntentLogManager
import org.xintent.flammenwerfer.net.XIntentTransport
import org.xintent.flammenwerfer.protocol.XIntentProtocolParser
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder

object XIntentBlobClient {
    private const val TAG = "XIntentClient"

    data class DownloadedBlob(
        val file: File,
        val fileName: String,
        val mimeType: String,
        val sizeBytes: Long,
    )

    fun parseContentDispositionFileName(header: String?): String? {
        if (header.isNullOrBlank()) return null
        val utf8Match = Regex("""filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)""", RegexOption.IGNORE_CASE)
            .find(header)?.groupValues?.getOrNull(1)?.trim()?.trim('"')
        if (!utf8Match.isNullOrBlank()) {
            return try {
                URLDecoder.decode(utf8Match, "UTF-8").takeIf { it.isNotBlank() }
            } catch (_: Exception) {
                utf8Match
            }
        }
        val plainMatch = Regex("""filename\s*=\s*"?([^";\r\n]+)"?""", RegexOption.IGNORE_CASE)
            .find(header)?.groupValues?.getOrNull(1)?.trim()
        return plainMatch?.takeIf { it.isNotBlank() }
    }

    fun normalizeMimeType(rawMime: String?): String {
        val cleaned = rawMime.orEmpty().substringBefore(';').trim().lowercase()
        return if (cleaned.contains('/')) cleaned else ""
    }

    private fun sanitizeFileName(rawName: String, fallback: String): String {
        val leaf = rawName.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("""[\u0000-\u001F:*?"<>|]"""), "_")
            .trim()
            .trimStart('.')
        return leaf.ifBlank { fallback }
    }

    fun unlinkXBlob(baseUrl: String, blobId: Long) {
        if (blobId <= 0) {
            Log.e(TAG, "Attempt to unlink invalid blobId $blobId")
            return
        }
        val hexBlobId = XIntentProtocolParser.formatBlobIdHex(blobId)
        try {
            val url = URL("$baseUrl/xblob/$hexBlobId")
            val connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "DELETE"
                connectTimeout = 5000
                readTimeout = 5000
                setRequestProperty("X-Forwarded-By", "flammenwerfer")
            }
            val responseCode = connection.responseCode
            Log.i(TAG, "Unlinked xblob $hexBlobId (u32: $blobId) at $baseUrl [$responseCode]")
        } catch (e: Exception) {
            Log.e(TAG, "Error unlinking xblob $hexBlobId (u32: $blobId) at $baseUrl", e)
        }
    }

    suspend fun uploadXBlob(
        context: Context,
        name: String,
        type: String,
        inputStream: InputStream,
        size: Long,
        onProgress: ((bytesWritten: Long, totalBytes: Long) -> Unit)? = null,
        baseUrl: String? = null,
        extraHeaders: Map<String, String> = emptyMap(),
    ): String? = uploadXBlobToUrl(
        baseUrl = baseUrl?.trim()?.removeSuffix("/")?.takeIf { it.isNotBlank() } ?: XIntentPreferences.getServerUrl(context),
        name = name,
        type = type,
        inputStream = inputStream,
        size = size,
        onProgress = onProgress,
        extraHeaders = extraHeaders,
    )

    suspend fun uploadXBlobToUrl(
        baseUrl: String,
        name: String,
        type: String,
        inputStream: InputStream,
        size: Long,
        onProgress: ((bytesWritten: Long, totalBytes: Long) -> Unit)? = null,
        extraHeaders: Map<String, String> = emptyMap(),
    ): String? = withContext(Dispatchers.IO) {
        val fullUrl = "${baseUrl.trimEnd('/')}/xblob"

        val logPrefix = "[XBlob Upload]"
        XIntentLogManager.addLog("$logPrefix Uploading stream $name ($type, $size bytes) to $baseUrl...")

        try {
            val url = URL(fullUrl)
            val connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                doOutput = true
                connectTimeout = 15000
                readTimeout = 60000
                setRequestProperty("Content-Type", type)
                if (size > 0) {
                    setFixedLengthStreamingMode(size)
                    setRequestProperty("Content-Length", size.toString())
                }
                setRequestProperty("Content-Disposition", "attachment; filename=\"$name\"")
                setRequestProperty("X-Forwarded-By", "flammenwerfer")
                for ((k, v) in extraHeaders) {
                    setRequestProperty(k, v)
                }
            }

            connection.outputStream.use { os ->
                inputStream.use { input ->
                    val buffer = ByteArray(8192)
                    var bytesWritten = 0L
                    var bytesRead: Int
                    while (input.read(buffer).also { bytesRead = it } != -1) {
                        os.write(buffer, 0, bytesRead)
                        bytesWritten += bytesRead
                        if (size > 0 && onProgress != null) {
                            onProgress(bytesWritten, size)
                        }
                    }
                }
                os.flush()
            }

            val responseCode = connection.responseCode
            if (responseCode in 200..299) {
                val responseText = connection.inputStream.bufferedReader().use { it.readText() }
                val jsonObjects = XIntentProtocolParser.extractJsonObjects(responseText)
                var blobIdHex = if (jsonObjects.isNotEmpty()) {
                    val obj = jsonObjects.first()
                    obj.optString("blobId", obj.optString("blob", ""))
                } else {
                    ""
                }
                if (blobIdHex.isBlank()) {
                    blobIdHex = connection.getHeaderField("X-Blob-Id") ?: ""
                }
                if (blobIdHex.isNotBlank()) {
                    XIntentLogManager.addLog("$logPrefix SUCCESS -> Blob ID $blobIdHex")
                    return@withContext blobIdHex
                }
            }
            XIntentLogManager.addLog("$logPrefix FAILED ($responseCode)")
        } catch (e: Exception) {
            Log.e(TAG, "Error uploading XBlob stream to $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.javaClass.simpleName}: ${e.message}")
        }
        return@withContext null
    }

    suspend fun uploadXBlob(
        context: Context,
        name: String,
        type: String,
        rawBytes: ByteArray,
        baseUrl: String? = null,
        extraHeaders: Map<String, String> = emptyMap(),
    ): String? = uploadXBlob(
        context = context,
        name = name,
        type = type,
        inputStream = rawBytes.inputStream(),
        size = rawBytes.size.toLong(),
        baseUrl = baseUrl,
        extraHeaders = extraHeaders,
    )

    data class DirectPullResult(
        val blobIdHex: String?,
        val statusCode: Int,
        val fallbackRecommended: Boolean,
    )

    suspend fun requestDirectPull(
        targetBaseUrl: String,
        sourceHost: String,
        sourceBridgeUrl: String,
        sourceBlobIdHex: String,
        name: String? = null,
        type: String? = null,
        size: Long? = null,
        token: String? = null,
    ): DirectPullResult = withContext(Dispatchers.IO) {
        val fullUrl = "${targetBaseUrl.trimEnd('/')}/xblob/pull"
        try {
            val payload = JSONObject().apply {
                put("sourceHost", sourceHost)
                put("sourceBridgeUrl", sourceBridgeUrl.trimEnd('/'))
                put("sourceBlobId", sourceBlobIdHex)
                if (!name.isNullOrBlank()) put("name", name)
                if (!type.isNullOrBlank()) put("type", type)
                if (size != null && size >= 0L) put("size", size)
                if (!token.isNullOrBlank()) put("token", token)
            }
            val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull())
            val request = Request.Builder()
                .url(fullUrl)
                .post(body)
                .header("X-Forwarded-By", "flammenwerfer")
                .build()

            XIntentTransport.okHttpClient.newCall(request).execute().use { response ->
                val code = response.code
                val text = response.body?.string().orEmpty()
                if (response.isSuccessful) {
                    val jsonObjects = XIntentProtocolParser.extractJsonObjects(text)
                    var blobIdHex = jsonObjects.firstOrNull()?.let { obj ->
                        obj.optString("blobId", obj.optString("blob", ""))
                    }.orEmpty()
                    if (blobIdHex.isBlank()) {
                        blobIdHex = response.header("X-Blob-Id").orEmpty()
                    }
                    if (blobIdHex.isNotBlank()) {
                        XIntentLogManager.addLog("[XBlob Pull] Direct pull succeeded on $targetBaseUrl -> $blobIdHex")
                        return@withContext DirectPullResult(blobIdHex, code, fallbackRecommended = false)
                    }
                }
                val fallback = code == 404 || code == 405 || code == 501 || code == 502 || code == 503 || code == 504
                DirectPullResult(null, code, fallbackRecommended = fallback)
            }
        } catch (e: Exception) {
            Log.d(TAG, "Direct pull attempt to $fullUrl failed, will fallback: ${e.message}")
            DirectPullResult(null, -1, fallbackRecommended = true)
        }
    }

    suspend fun pipeXBlob(
        sourceBaseUrl: String,
        sourceBlobId: Long,
        targetBaseUrl: String,
        originHost: String,
        fallbackName: String = "blob.bin",
        fallbackMimeType: String = "application/octet-stream",
    ): String? = withContext(Dispatchers.IO) {
        if (sourceBlobId <= 0L) return@withContext null
        val hexSourceId = XIntentProtocolParser.formatBlobIdHex(sourceBlobId)
        val getUrl = "${sourceBaseUrl.trimEnd('/')}/xblob/$hexSourceId"
        val putUrl = "${targetBaseUrl.trimEnd('/')}/xblob"
        val logPrefix = "[XBlob NAT Pipe]"
        XIntentLogManager.addLog("$logPrefix Streaming $originHost:$hexSourceId -> $targetBaseUrl...")

        try {
            val getReq = Request.Builder()
                .url(getUrl)
                .get()
                .header("Accept", "*/*")
                .header("X-Forwarded-By", "flammenwerfer")
                .build()

            XIntentTransport.okHttpClient.newCall(getReq).execute().use { getRes ->
                if (!getRes.isSuccessful) {
                    XIntentLogManager.addLog("$logPrefix GET FAILED (${getRes.code}) from $getUrl")
                    return@withContext null
                }
                val body = getRes.body ?: return@withContext null
                val contentType = normalizeMimeType(getRes.header("Content-Type"))
                    .ifBlank { normalizeMimeType(fallbackMimeType) }
                    .ifBlank { "application/octet-stream" }
                val fileName = parseContentDispositionFileName(getRes.header("Content-Disposition"))
                    ?.let { sanitizeFileName(it, fallbackName) }
                    ?: sanitizeFileName(fallbackName, "blob.bin")
                val contentLength = body.contentLength()
                val mediaType = contentType.toMediaTypeOrNull()

                val streamingBody = object : RequestBody() {
                    override fun contentType() = mediaType
                    override fun contentLength(): Long = contentLength
                    override fun writeTo(sink: BufferedSink) {
                        body.byteStream().use { input ->
                            val buffer = ByteArray(65536)
                            var read: Int
                            while (input.read(buffer).also { read = it } != -1) {
                                sink.write(buffer, 0, read)
                            }
                        }
                    }
                }

                val putReq = Request.Builder()
                    .url(putUrl)
                    .put(streamingBody)
                    .header("Content-Type", contentType)
                    .header("Content-Disposition", "attachment; filename=\"$fileName\"")
                    .header("X-Forwarded-By", "flammenwerfer")
                    .header("X-Origin-Host", originHost)
                    .header("X-Origin-Blob-Id", hexSourceId)
                    .header("X-Origin-Bridge-Url", sourceBaseUrl.trimEnd('/'))
                    .build()

                XIntentTransport.okHttpClient.newCall(putReq).execute().use { putRes ->
                    val putText = putRes.body?.string().orEmpty()
                    if (putRes.isSuccessful) {
                        val jsonObjects = XIntentProtocolParser.extractJsonObjects(putText)
                        var farBlobHex = jsonObjects.firstOrNull()?.let { obj ->
                            obj.optString("blobId", obj.optString("blob", ""))
                        }.orEmpty()
                        if (farBlobHex.isBlank()) {
                            farBlobHex = putRes.header("X-Blob-Id").orEmpty()
                        }
                        if (farBlobHex.isNotBlank()) {
                            XIntentLogManager.addLog("$logPrefix SUCCESS $originHost:$hexSourceId -> $targetBaseUrl:$farBlobHex")
                            return@withContext farBlobHex
                        }
                    }
                    XIntentLogManager.addLog("$logPrefix PUT FAILED (${putRes.code}) to $putUrl")
                    null
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error piping XBlob $hexSourceId from $sourceBaseUrl to $targetBaseUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.message}")
            null
        }
    }

    suspend fun downloadXBlob(
        baseUrl: String,
        blobId: Long,
        destinationDir: File,
        fallbackFileName: String,
        fallbackMimeType: String = "application/octet-stream",
        onProgress: ((bytesRead: Long, totalBytes: Long) -> Unit)? = null,
    ): DownloadedBlob? = withContext(Dispatchers.IO) {
        if (blobId <= 0L) return@withContext null
        val hexBlobId = XIntentProtocolParser.formatBlobIdHex(blobId)
        val fullUrl = "${baseUrl.trimEnd('/')}/xblob/$hexBlobId"
        val logPrefix = "[XBlob Download]"
        XIntentLogManager.addLog("$logPrefix Downloading blob $hexBlobId from $fullUrl...")

        try {
            val request = Request.Builder()
                .url(fullUrl)
                .get()
                .header("Accept", "*/*")
                .header("X-Forwarded-By", "flammenwerfer")
                .build()

            XIntentTransport.okHttpClient.newCall(request).execute().use { response ->
                val responseCode = response.code
                if (!response.isSuccessful) {
                    XIntentLogManager.addLog("$logPrefix FAILED ($responseCode) for blob $hexBlobId")
                    return@withContext null
                }
                val body = response.body ?: run {
                    XIntentLogManager.addLog("$logPrefix FAILED (empty body) for blob $hexBlobId")
                    return@withContext null
                }

                val headerMime = normalizeMimeType(response.header("Content-Type"))
                val resolvedMime = when {
                    headerMime.isNotBlank() && headerMime != "application/octet-stream" -> headerMime
                    normalizeMimeType(fallbackMimeType).isNotBlank() -> normalizeMimeType(fallbackMimeType)
                    headerMime.isNotBlank() -> headerMime
                    else -> "application/octet-stream"
                }
                val headerName = parseContentDispositionFileName(response.header("Content-Disposition"))
                val resolvedName = sanitizeFileName(headerName ?: fallbackFileName, fallbackFileName.ifBlank { "transfer.bin" })
                val totalBytes = body.contentLength()

                if (!destinationDir.exists()) {
                    destinationDir.mkdirs()
                }
                val outFile = File(destinationDir, resolvedName)
                var bytesReadTotal = 0L
                var lastProgressTimeMs = 0L
                body.byteStream().use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buffer = ByteArray(65536)
                        var count: Int
                        while (input.read(buffer).also { count = it } != -1) {
                            output.write(buffer, 0, count)
                            bytesReadTotal += count
                            if (onProgress != null) {
                                val now = System.currentTimeMillis()
                                if (now - lastProgressTimeMs >= 100L) {
                                    lastProgressTimeMs = now
                                    onProgress.invoke(bytesReadTotal, totalBytes)
                                }
                            }
                        }
                        output.flush()
                    }
                }
                onProgress?.invoke(bytesReadTotal, if (totalBytes > 0L) totalBytes else bytesReadTotal)

                XIntentLogManager.addLog("$logPrefix SUCCESS -> $resolvedName ($resolvedMime, $bytesReadTotal bytes)")
                DownloadedBlob(
                    file = outFile,
                    fileName = resolvedName,
                    mimeType = resolvedMime,
                    sizeBytes = bytesReadTotal,
                )
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error downloading XBlob $hexBlobId from $fullUrl", e)
            XIntentLogManager.addLog("$logPrefix ERROR: ${e.javaClass.simpleName}: ${e.message}")
            null
        }
    }
}
