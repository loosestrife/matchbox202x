package org.xintent.flammenwerfer

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.xintent.flammenwerfer.storage.XIntentBlobClient

class IncomingTransferManagerTest {

    @Test
    fun testParseUiCopyWithXBlob() {
        val json = JSONObject().apply {
            put("intent", "ui.Copy")
            put("app", "user-phone:flammenwerfer")
            put("mimeType", "text/plain; charset=utf-8")
            put("size", 24)
            put("dataBlob", "0x105")
        }

        val req = IncomingTransferManager.parseIncomingTransferJson("ui.Copy", json, "http://10.0.2.2:12345")
        assertEquals("ui.Copy", req.intentName)
        assertEquals("clipboard.txt", req.effectiveFileName)
        assertFalse(req.hasExplicitFileName)
        assertEquals("text/plain", req.effectiveMimeType)
        assertEquals(24L, req.effectiveSizeBytes)
        assertEquals(0x105L, req.dataBlobId)
        assertEquals("0x105", req.dataBlobHex)
        assertNull(req.inlineText)
    }

    @Test
    fun testParseFsSendToWithXBlobAndExplicitName() {
        val json = JSONObject().apply {
            put("intent", "fs.SendTo")
            put("app", "user-phone:flammenwerfer")
            put("name", "../../weird:dir/photo.png")
            put("mimeType", "image/png")
            put("size", 4096)
            put("dataBlob", "0x2a0")
        }

        val req = IncomingTransferManager.parseIncomingTransferJson("fs.SendTo", json, "http://10.0.2.2:12345")
        assertEquals("fs.SendTo", req.intentName)
        assertEquals("photo.png", req.effectiveFileName)
        assertTrue(req.hasExplicitFileName)
        assertEquals("image/png", req.effectiveMimeType)
        assertEquals(4096L, req.effectiveSizeBytes)
        assertEquals(0x2a0L, req.dataBlobId)
        assertEquals("0x2a0", req.dataBlobHex)
    }

    @Test
    fun testParseInlineTextUiCopy() {
        val json = JSONObject().apply {
            put("intent", "ui.Copy")
            put("text", "Hello Android clipboard!")
        }

        val req = IncomingTransferManager.parseIncomingTransferJson("ui.Copy", json, "http://10.0.2.2:12345")
        assertEquals("ui.Copy", req.intentName)
        assertEquals("clipboard.txt", req.effectiveFileName)
        assertFalse(req.hasExplicitFileName)
        assertEquals("text/plain", req.effectiveMimeType)
        assertEquals("Hello Android clipboard!", req.inlineText)
        assertNotNull(req.inlineBytes)
        assertEquals("Hello Android clipboard!".length.toLong(), req.effectiveSizeBytes)
        assertNull(req.dataBlobId)
    }

    @Test
    fun testContentDispositionFilenameParsing() {
        assertEquals(
            "cat.png",
            XIntentBlobClient.parseContentDispositionFileName("""attachment; filename="cat.png""""),
        )
        assertEquals(
            "my report.pdf",
            XIntentBlobClient.parseContentDispositionFileName("""attachment; filename*=UTF-8''my%20report.pdf"""),
        )
        assertNull(XIntentBlobClient.parseContentDispositionFileName("inline"))
    }

    @Test
    fun testHelpersSanitizeAndFormat() {
        assertEquals("hello_world.txt", IncomingTransferManager.sanitizeFileName("../a/b/hello:world.txt", "fallback.bin"))
        assertEquals("transfer.pdf", IncomingTransferManager.inferDefaultFileName("fs.SendTo", "application/pdf"))
        assertEquals("clipboard.html", IncomingTransferManager.inferDefaultFileName("ui.Copy", "text/html; charset=utf-8"))
        assertEquals("512 B", IncomingTransferManager.formatFileSize(512))
        assertEquals("2.0 KB", IncomingTransferManager.formatFileSize(2048))
        assertEquals("1.5 MB", IncomingTransferManager.formatFileSize((1.5 * 1024 * 1024).toLong()))
        assertTrue(IncomingTransferManager.isTextMimeType("text/plain"))
        assertTrue(IncomingTransferManager.isTextMimeType("application/json"))
        assertFalse(IncomingTransferManager.isTextMimeType("image/png"))
    }
}
