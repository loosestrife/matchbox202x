# Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/DataTransferInstrumentedTest.kt

## Purpose
Instrumented (on-device) test of the full incoming data-transfer flow: verifies the phone advertises `ui.Copy` / `fs.SendTo` in the session catalog, receives a desktop `ui.Copy` text transfer and a desktop `fs.SendTo` PNG file transfer as Android notifications, opens `DataTransferActivity` from the notification's `PendingIntent` for each, and exercises the Save / Share / Copy actions end to end.

## Role in the architecture
The Android half of the monorepo's data-transfer E2E test. The orchestrator `tests/test_atd_data_transfer.js` spins up Xvfb + `cool-service-lighter` (xbus-daemon + cool-http-bridge) on port 12358, launches this test via `adb shell am instrument` with `-e serverUrl`/`-e hostname`, then uses `final-copy-pro.js` to send a real `ui.Copy` (`--echo "Hello from desktop ui.Copy 2026!"`) and an `fs.SendTo` of `/tmp/test_transfer_sample.png` (a 1×1 PNG) to `user-phone:flammenwerfer`. This test proves the phone side of "hang the Android off your X session": the `FLAMMENWERFER_MANIFEST` capabilities are advertised, `XIntentDispatcher` → `IncomingTransferManager` queues the requests and posts the notifications, and the `DataTransferActivity` UI plus the SAF save / FileProvider share / clipboard paths all work against a live session.

## Key exports / API
- Class `DataTransferInstrumentedTest`, `@RunWith(AndroidJUnit4::class)`, `@get:Rule val composeTestRule = createEmptyComposeRule()`:
  - `setUp()`: app context from `ApplicationProvider`; instrumentation args `serverUrl` (default `http://127.0.0.1:12358`) and `hostname` (default `user-phone`); `XIntentTransport.disconnectWebSocket()`; `XIntentPreferences.setServerUrl`/`setHostname`; `NotificationManager.cancelAll()`; `XIntentClient.connectWebSocket(appContext)`.
  - `tearDown()`: `cancelAll()` + `XIntentTransport.disconnectWebSocket(appContext)`.
  - Helpers: `waitForCondition(timeoutMs, predicate)` (200 ms poll loop); `findActiveNotificationByTitle(titleSubstring)` (scans `nm.activeNotifications` for `EXTRA_TITLE` containing the substring).
  - Single test `advertiseAndHandleUiCopyAndFsSaveAsDataTransfers()`:
    1. Waits up to 15 s for `/api/tags` (`XIntentCatalogParser.fetchRemoteTagsJson`) to advertise `user-phone:flammenwerfer` under **both** `intents.ui.Copy` and `intents.fs.SendTo`.
    2. Waits up to 25 s for a pending `ui.Copy` request in `IncomingTransferManager.getPendingTransfers()` **and** an active notification titled `Data transfer request (ui.Copy)`; asserts the notification has a `contentIntent` (the `PendingIntent` that opens the activity).
    3. `ActivityScenario.launch<DataTransferActivity>(buildActivityIntent(appContext, reqCopy))` (the same intent the notification uses), then Compose assertions: the expected text `Hello from desktop ui.Copy 2026!` is displayed (10 s `waitUntil`), and `Save` / `Share` / `Copy` buttons are displayed; taps `Copy` and waits up to 5 s for the Android clipboard to contain the exact expected text (read on the main thread via `runOnMainSync`).
    4. Waits up to 25 s for a pending `fs.SendTo` request whose `effectiveFileName` contains `test_transfer_sample.png` **and** a `Data transfer request (fs.SendTo)` notification.
    5. `ActivityScenario.launch<DataTransferActivity>(buildActivityIntent(...))` for it, then:
       - Compose: `test_transfer_sample.png`, `Save`, `Share`, `Copy` all displayed.
       - Taps `Copy` → the XBlob is downloaded and waits up to 10 s for the clipboard to hold a URI; reads the URI's bytes and asserts the 16-byte PNG header (`0x89 50 4E 47 0D 0A 1A 0A 00 00 00 0D 49 48 44 52`).
       - `buildCreateDocumentIntent(reqSaveAs)` → `ACTION_CREATE_DOCUMENT`, `CATEGORY_OPENABLE`, type `image/png`, `EXTRA_TITLE "test_transfer_sample.png"`.
       - `materializeTransfer(appContext, reqSaveAs)` → non-null file; `saveTransferToUri(..., Uri.fromFile(cacheDir/saved_test_output.png))` → `true`, and the saved file starts with the PNG header.
       - `buildShareChooserIntent(appContext, reqSaveAs, materializedFile)` → `ACTION_CHOOSER`; the inner `EXTRA_INTENT` (extracted TIRAMISU-typingly on API 33+, legacy `getParcelableExtra` below) is `ACTION_SEND` with type `image/png`, `FLAG_GRANT_READ_URI_PERMISSION` set, and an `EXTRA_STREAM` whose bytes start with the PNG header and whose URI equals `FileProvider.getUriForFile(appContext, "<package>.fileprovider", materializedFile)`.
  - Constants: `expectedText` = `Hello from desktop ui.Copy 2026!`; `expectedPngHeader` = PNG signature + IHDR length/type (16 bytes).

## Dependencies
- Imports: `android.app.{Notification, NotificationManager}`, `android.content.{ClipboardManager, Context, Intent}`, `android.net.Uri`, `android.os.Build`, `androidx.compose.ui.test.{assertIsDisplayed, junit4.createEmptyComposeRule, onNodeWithText, performClick}`, `androidx.core.content.FileProvider`, `androidx.test.core.app.{ActivityScenario, ApplicationProvider}`, `androidx.test.ext.junit.runners.AndroidJUnit4`, `androidx.test.platform.app.InstrumentationRegistry`, `kotlinx.coroutines.runBlocking`, `org.json.JSONObject`, `org.junit.{After, Assert.*, Before, Rule, Test, runner.RunWith}`, `java.io.File`.
- Same package (no import): `XIntentClient` (`connectWebSocket`), `XIntentCatalogParser` (`fetchRemoteTagsJson`), `IncomingTransferManager` (`getPendingTransfers`, `buildActivityIntent`, `materializeTransfer`, `saveTransferToUri`, `buildCreateDocumentIntent`, `buildShareChooserIntent`) and `IncomingTransferRequest`, `DataTransferActivity`, `config.XIntentPreferences`, `net.XIntentTransport`.
- Used by: `tests/test_atd_data_transfer.js` launches `org.xintent.flammenwerfer.DataTransferInstrumentedTest#advertiseAndHandleUiCopyAndFsSaveAsDataTransfers` via `adb ... am instrument` (runner `org.xintent.flammenwerfer.test/androidx.test.runner.AndroidJUnitRunner`).

## Notes
- **Requires the live E2E stack**: cool-http-bridge on `127.0.0.1:12358` (adb-reversed to the ATD emulator) with the desktop actually sending both transfers; without it the 15 s/25 s waits time out and the test fails. Same pattern as `LiveMigrateEspressoWebTest`.
- **Mutates app state**: re-points `serverUrl`/`hostname` for the run, cancels all notifications in setup and teardown, and disconnects the WebSocket in teardown; the previous server URL is not restored.
- The clipboard is read via `InstrumentationRegistry.getInstrumentation().runOnMainSync` because `ClipboardManager` access must happen on the main thread.
- The PNG header check is what proves the binary path went through the real XBLOB download (`dataBlob` id in the message → `downloadXBlob`), not inline bytes: the test file's payload only ever exists on the session's blob store.
