package org.xintent.flammenwerfer

import android.app.Notification
import android.app.NotificationManager
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.content.FileProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.net.XIntentTransport
import java.io.File

@RunWith(AndroidJUnit4::class)
class DataTransferInstrumentedTest {

    @get:Rule
    val composeTestRule = createEmptyComposeRule()

    private lateinit var appContext: Context
    private lateinit var serverUrl: String

    @Before
    fun setUp() {
        appContext = ApplicationProvider.getApplicationContext()
        val args = InstrumentationRegistry.getArguments()
        serverUrl = args.getString("serverUrl")?.takeIf { it.isNotBlank() } ?: "http://127.0.0.1:12358"
        val hostname = args.getString("hostname")?.takeIf { it.isNotBlank() } ?: "user-phone"

        XIntentTransport.disconnectWebSocket()
        XIntentPreferences.setServerUrl(appContext, serverUrl)
        XIntentPreferences.setHostname(appContext, hostname)

        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancelAll()
        XIntentClient.connectWebSocket(appContext)
    }

    @After
    fun tearDown() {
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancelAll()
        XIntentTransport.disconnectWebSocket(appContext)
    }

    private fun waitForCondition(timeoutMs: Long, predicate: () -> Boolean): Boolean {
        val start = System.currentTimeMillis()
        while (System.currentTimeMillis() - start < timeoutMs) {
            if (predicate()) return true
            Thread.sleep(200)
        }
        return false
    }

    private fun findActiveNotificationByTitle(titleSubstring: String): Notification? {
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        return nm.activeNotifications
            .firstOrNull { sbn ->
                val title = sbn.notification.extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
                title.contains(titleSubstring)
            }
            ?.notification
    }

    @Test
    fun advertiseAndHandleUiCopyAndFsSaveAsDataTransfers() {
        val expectedText = "Hello from desktop ui.Copy 2026!"
        val expectedPngHeader = byteArrayOf(
            0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
        )

        // 1. Verify /api/tags advertises user-phone:flammenwerfer for ui.Copy and fs.SendTo
        var advertisedBoth = false
        val advertisedOk = waitForCondition(15000) {
            val tagsStr = runBlocking { XIntentCatalogParser.fetchRemoteTagsJson(appContext) } ?: return@waitForCondition false
            val root = try { JSONObject(tagsStr) } catch (_: Exception) { return@waitForCondition false }
            val intents = root.optJSONObject("intents") ?: return@waitForCondition false
            val uiCopyList = intents.optJSONArray("ui.Copy")?.toString().orEmpty()
            val fsSendToList = intents.optJSONArray("fs.SendTo")?.toString().orEmpty()
            advertisedBoth = uiCopyList.contains("user-phone:flammenwerfer") && fsSendToList.contains("user-phone:flammenwerfer")
            advertisedBoth
        }
        assertTrue("Expected /api/tags to advertise user-phone:flammenwerfer for ui.Copy and fs.SendTo", advertisedOk)

        // 2. Wait for incoming ui.Copy transfer & notification posted by Flammenwerfer
        var copyRequest: IncomingTransferRequest? = null
        val copyNotified = waitForCondition(25000) {
            copyRequest = IncomingTransferManager.getPendingTransfers().firstOrNull { it.intentName == "ui.Copy" }
            val notif = findActiveNotificationByTitle("Data transfer request (ui.Copy)")
            copyRequest != null && notif != null
        }
        assertTrue("Expected ui.Copy notification to pop up", copyNotified)
        val reqCopy = copyRequest!!
        val copyNotif = findActiveNotificationByTitle("Data transfer request (ui.Copy)")
        assertNotNull("Expected ui.Copy notification to have a contentIntent", copyNotif?.contentIntent)

        // 3. Open DataTransferActivity (same intent used by notification PendingIntent) & verify Save / Share / Copy + Copy to clipboard
        ActivityScenario.launch<DataTransferActivity>(
            IncomingTransferManager.buildActivityIntent(appContext, reqCopy)
        ).use {
            composeTestRule.waitUntil(timeoutMillis = 10000) {
                try {
                    composeTestRule.onNodeWithText(expectedText).assertIsDisplayed()
                    true
                } catch (_: Throwable) {
                    false
                }
            }
            composeTestRule.onNodeWithText("Save").assertIsDisplayed()
            composeTestRule.onNodeWithText("Share").assertIsDisplayed()
            composeTestRule.onNodeWithText("Copy").assertIsDisplayed()

            // Tap Copy -> verify text is shoved into Android clipboard
            composeTestRule.onNodeWithText("Copy").performClick()

            val clipboardUpdated = waitForCondition(5000) {
                var clipText = ""
                InstrumentationRegistry.getInstrumentation().runOnMainSync {
                    val cb = appContext.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipText = cb.primaryClip?.getItemAt(0)?.text?.toString().orEmpty()
                }
                clipText == expectedText
            }
            assertTrue("Expected Android clipboard to contain '$expectedText'", clipboardUpdated)
        }

        // 4. Wait for incoming fs.SendTo binary file transfer & notification
        var sendToRequest: IncomingTransferRequest? = null
        val sendToNotified = waitForCondition(25000) {
            sendToRequest = IncomingTransferManager.getPendingTransfers().firstOrNull {
                it.intentName == "fs.SendTo" && it.effectiveFileName.contains("test_transfer_sample.png")
            }
            val notif = findActiveNotificationByTitle("Data transfer request (fs.SendTo)")
            sendToRequest != null && notif != null
        }
        assertTrue("Expected fs.SendTo notification for test_transfer_sample.png to pop up", sendToNotified)
        val reqSaveAs = sendToRequest!!

        // 5. Open DataTransferActivity for fs.SendTo -> verify Save / Share / Copy UI + Save intent + Share intent + binary clipboard copy
        ActivityScenario.launch<DataTransferActivity>(
            IncomingTransferManager.buildActivityIntent(appContext, reqSaveAs)
        ).use {
            composeTestRule.onNodeWithText("test_transfer_sample.png").assertIsDisplayed()
            composeTestRule.onNodeWithText("Save").assertIsDisplayed()
            composeTestRule.onNodeWithText("Share").assertIsDisplayed()
            composeTestRule.onNodeWithText("Copy").assertIsDisplayed()

            // Tap Copy -> downloads XBlob, puts FileProvider URI into Android clipboard
            composeTestRule.onNodeWithText("Copy").performClick()

            var copiedUri: Uri? = null
            val uriCopied = waitForCondition(10000) {
                InstrumentationRegistry.getInstrumentation().runOnMainSync {
                    val cb = appContext.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    copiedUri = cb.primaryClip?.getItemAt(0)?.uri
                }
                copiedUri != null
            }
            assertTrue("Expected Android clipboard to hold a FileProvider URI for binary PNG", uriCopied)
            val copiedBytes = appContext.contentResolver.openInputStream(copiedUri!!)?.use { it.readBytes() }
            assertNotNull("Expected clipboard URI to be readable", copiedBytes)
            assertArrayEquals(expectedPngHeader, copiedBytes!!.copyOfRange(0, expectedPngHeader.size))

            // Verify standard Android file-saving intent (ACTION_CREATE_DOCUMENT)
            val createDocIntent = IncomingTransferManager.buildCreateDocumentIntent(reqSaveAs)
            assertEquals(Intent.ACTION_CREATE_DOCUMENT, createDocIntent.action)
            assertTrue(createDocIntent.categories.contains(Intent.CATEGORY_OPENABLE))
            assertEquals("image/png", createDocIntent.type)
            assertEquals("test_transfer_sample.png", createDocIntent.getStringExtra(Intent.EXTRA_TITLE))

            // Verify writing file to destination URI
            val materializedFile = runBlocking { IncomingTransferManager.materializeTransfer(appContext, reqSaveAs) }
            assertNotNull("Expected materialized file to exist", materializedFile)
            val destFile = File(appContext.cacheDir, "saved_test_output.png")
            val destUri = Uri.fromFile(destFile)
            val savedOk = runBlocking { IncomingTransferManager.saveTransferToUri(appContext, materializedFile!!, destUri) }
            assertTrue("Expected saveTransferToUri to succeed", savedOk)
            assertArrayEquals(expectedPngHeader, destFile.readBytes().copyOfRange(0, expectedPngHeader.size))

            // Verify standard Android file-sharing chooser intent (ACTION_CHOOSER -> ACTION_SEND with FileProvider URI)
            val chooserIntent = IncomingTransferManager.buildShareChooserIntent(appContext, reqSaveAs, materializedFile!!)
            assertEquals(Intent.ACTION_CHOOSER, chooserIntent.action)
            val innerSendIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                chooserIntent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            } else {
                @Suppress("DEPRECATION")
                chooserIntent.getParcelableExtra(Intent.EXTRA_INTENT)
            }
            assertNotNull("Expected inner ACTION_SEND intent", innerSendIntent)
            assertEquals(Intent.ACTION_SEND, innerSendIntent!!.action)
            assertEquals("image/png", innerSendIntent.type)
            assertTrue((innerSendIntent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0)
            val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                innerSendIntent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                innerSendIntent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            assertNotNull("Expected EXTRA_STREAM URI", streamUri)
            val sharedBytes = appContext.contentResolver.openInputStream(streamUri!!)?.use { it.readBytes() }
            assertNotNull("Expected shared FileProvider URI to be readable", sharedBytes)
            assertArrayEquals(expectedPngHeader, sharedBytes!!.copyOfRange(0, expectedPngHeader.size))
            assertEquals(
                FileProvider.getUriForFile(appContext, "${appContext.packageName}.fileprovider", materializedFile),
                streamUri,
            )
        }
    }
}
