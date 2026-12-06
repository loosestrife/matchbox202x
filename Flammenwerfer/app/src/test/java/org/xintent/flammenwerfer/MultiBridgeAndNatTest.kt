package org.xintent.flammenwerfer

import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.xintent.flammenwerfer.config.BridgeConfig
import org.xintent.flammenwerfer.config.BridgeRegistry
import org.xintent.flammenwerfer.config.XIntentPreferences
import org.xintent.flammenwerfer.storage.XBlobNatManager
import org.xintent.flammenwerfer.storage.XIntentBlobClient

class MultiBridgeAndNatTest {

    private val desktopBridge = BridgeConfig(
        id = "user-desktop",
        name = "user-desktop",
        url = "https://user-desktop.ts.net:12346",
        active = true,
    )
    private val laptopBridge = BridgeConfig(
        id = "user-laptop",
        name = "user-laptop",
        url = "https://user-laptop.ts.net:12346",
        active = true,
    )

    @Before
    fun setUp() {
        BridgeRegistry.clearCatalogMappings()
        XBlobNatManager.resetForTesting()
    }

    @After
    fun tearDown() {
        BridgeRegistry.clearCatalogMappings()
        XBlobNatManager.resetForTesting()
    }

    @Test
    fun serializeAndParseBridgesRoundTrip() {
        val bridges = listOf(
            desktopBridge,
            laptopBridge.copy(active = false),
        )
        val json = XIntentPreferences.serializeBridges(bridges)
        val parsed = XIntentPreferences.parseBridgesJson(json)
        assertEquals(2, parsed.size)
        assertEquals("user-desktop", parsed[0].name)
        assertEquals("https://user-desktop.ts.net:12346", parsed[0].normalizedUrl)
        assertTrue(parsed[0].active)
        assertEquals("user-laptop", parsed[1].name)
        assertEquals(false, parsed[1].active)
    }

    @Test
    fun remoteRoutingModeHelpers() {
        val mode = XIntentPreferences.remoteModeFor("user-laptop")
        assertEquals("remote:user-laptop", mode)
        assertEquals("user-laptop", XIntentPreferences.extractRemoteTarget(mode))
        assertTrue(XIntentPreferences.isRemoteRoutingMode(mode))
        assertTrue(XIntentPreferences.isRemoteRoutingMode("doRemoteAudioCapture"))
        assertNull(XIntentPreferences.extractRemoteTarget("normal"))
        assertNull(XIntentPreferences.extractRemoteTarget("doLocalAudioCapture"))
    }

    @Test
    fun bridgeRegistryResolvesByPrefixRoutingModeAndCatalog() {
        val bridges = listOf(desktopBridge, laptopBridge)

        // Explicit host:app prefix
        assertEquals(
            laptopBridge,
            BridgeRegistry.resolveTargetBridge(bridges, "user-laptop:cool-ebooks"),
        )
        assertEquals(
            desktopBridge,
            BridgeRegistry.resolveTargetBridge(bridges, "user-desktop:cool-clips"),
        )

        // Routing mode remote:<name>
        assertEquals(
            laptopBridge,
            BridgeRegistry.resolveTargetBridge(bridges, "cool-tts", routingMode = "remote:user-laptop"),
        )

        // Catalog ownership lookup
        BridgeRegistry.recordAppOwner("cool-ebooks", laptopBridge.id)
        assertEquals(
            laptopBridge,
            BridgeRegistry.resolveTargetBridge(bridges, "cool-ebooks"),
        )

        // Deactivated bridge is skipped in favor of active bridge
        val desktopOff = listOf(desktopBridge.copy(active = false), laptopBridge)
        assertEquals(
            laptopBridge,
            BridgeRegistry.resolveTargetBridge(desktopOff, "unknown-app"),
        )
    }

    @Test
    fun catalogMergerCombinesTwoBridgesAndDisambiguatesCollisions() {
        val desktopTags = """
            {
              "apps": {
                "cool-clips": { "name": "Cool Clips", "intents": { "fs.SendTo": { "Accept": "*/*" } } },
                "cool-amp": { "name": "Cool Amp", "mainCard": "index", "cards": ["index"] }
              },
              "intents": {
                "fs.SendTo": ["cool-clips"]
              }
            }
        """.trimIndent()
        val laptopTags = """
            {
              "apps": {
                "cool-clips": { "name": "Cool Clips", "intents": { "fs.SendTo": { "Accept": "*/*" } } },
                "cool-ebooks": { "name": "Cool Ebooks", "mainCard": "index", "cards": ["index"] }
              },
              "intents": {
                "fs.SendTo": ["cool-clips"]
              }
            }
        """.trimIndent()

        val mergedJson = XIntentCatalogParser.mergeTagsResponses(
            listOf(desktopBridge to desktopTags, laptopBridge to laptopTags)
        )

        val cards = XIntentCatalogParser.parseAppCards(mergedJson)
        assertEquals(2, cards.size)
        val amp = cards.first { it.appId == "cool-amp" }
        val ebooks = cards.first { it.appId == "cool-ebooks" }
        assertEquals("user-desktop", amp.bridgeName)
        assertEquals("user-laptop", ebooks.bridgeName)

        val sendToTargets = XIntentCatalogParser.parseSendToTargets(mergedJson)
        assertEquals(2, sendToTargets.size)
        assertTrue(sendToTargets.any { it.appId == "cool-clips" && it.bridgeName == "user-desktop" })
        assertTrue(sendToTargets.any { it.appId == "user-laptop:cool-clips" && it.bridgeName == "user-laptop" })
        assertEquals("user-laptop", BridgeRegistry.getRecordedBridgeIdForApp("cool-ebooks"))
        assertEquals("user-laptop", BridgeRegistry.getRecordedBridgeIdForApp("user-laptop:cool-clips"))
    }

    @Test
    fun natManagerAllocatesVirtualIdsAndFallsBackFrom501PullToPipe() = runBlocking {
        val entryA = XBlobNatManager.registerRemoteBlob(desktopBridge, 0x123L)
        val entryB = XBlobNatManager.registerRemoteBlob(laptopBridge, 0x123L)
        assertNotEquals(entryA.virtualId, entryB.virtualId)
        assertTrue(entryA.virtualId >= XBlobNatManager.VIRTUAL_BLOB_ID_BASE)

        var pullAttempts = 0
        var pipeAttempts = 0
        XBlobNatManager.directPullHandler = { targetUrl, sourceHost, sourceUrl, sourceHex, _, _, _ ->
            pullAttempts++
            assertEquals(desktopBridge.normalizedUrl, targetUrl)
            assertEquals("user-laptop", sourceHost)
            assertEquals(laptopBridge.normalizedUrl, sourceUrl)
            assertEquals("0x123", sourceHex)
            XIntentBlobClient.DirectPullResult(null, 501, fallbackRecommended = true)
        }
        XBlobNatManager.pipeHandler = { sourceUrl, sourceId, targetUrl, originHost, _, _ ->
            pipeAttempts++
            assertEquals(laptopBridge.normalizedUrl, sourceUrl)
            assertEquals(0x123L, sourceId)
            assertEquals(desktopBridge.normalizedUrl, targetUrl)
            assertEquals("user-laptop", originHost)
            "0x789"
        }

        // cool-ebooks on user-laptop sends fs.SendTo with dataBlob=0x123 to user-desktop
        val payload = JSONObject().apply {
            put("intent", "fs.SendTo")
            put("app", "user-desktop:cool-clips")
            put("name", "book.epub")
            put("type", "application/epub+zip")
            put("dataBlob", "0x123")
        }
        val natted = XBlobNatManager.natIntentPayloadBlobs(payload, laptopBridge, desktopBridge)
        assertEquals("0x789", natted.getString("dataBlob"))
        assertEquals(1, pullAttempts)
        assertEquals(1, pipeAttempts)

        // Second call reuses cached replica without another transfer
        val nattedAgain = XBlobNatManager.natIntentPayloadBlobs(payload, laptopBridge, desktopBridge)
        assertEquals("0x789", nattedAgain.getString("dataBlob"))
        assertEquals(1, pullAttempts)
        assertEquals(1, pipeAttempts)
    }

    @Test
    fun natManagerUsesDirectPullFastPathWhenSupported() = runBlocking {
        var pipeCalled = false
        XBlobNatManager.directPullHandler = { _, _, _, _, _, _, _ ->
            XIntentBlobClient.DirectPullResult("0x999", 200, fallbackRecommended = false)
        }
        XBlobNatManager.pipeHandler = { _, _, _, _, _, _ ->
            pipeCalled = true
            "0xbad"
        }

        val farId = XBlobNatManager.materializeForBridge(0x456L, laptopBridge, desktopBridge)
        assertNotNull(farId)
        assertEquals(0x999L, farId)
        assertEquals(false, pipeCalled)
    }
}
