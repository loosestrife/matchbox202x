# Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/LiveMigrateEspressoWebTest.kt

## Purpose
Instrumented (ATD = Android device) Espresso Web test that verifies the full 3-hop live-migration path ends on the phone: a cool-terminal card migrates user-laptop → user-desktop → `user-phone:flammenwerfer`, hydrates in `CardsActivity`'s WebView, and a bash PTY command typed via Espresso streams back through the XINTENT/XCHANNEL hops into the same WebView.

## Role in the architecture
This is the Android end of the monorepo's live-migration E2E test (the orchestrator is `tests/test_atd_espresso_live_migrate.js`, which drives Xvfb `:98`/`:99` Firefoxes and launches this very test via `adb shell am instrument`). It proves the XINTENT `xhtml.LiveMigrate`/`sys.LiveMigrate` intents, the XCHANNEL-style hop trail, and the XBLOB NAT rule (blobs only ride in message blob fields, with `nat=`/`bus=` blob IDs displayed) all work across the bridge into the phone's WebView — the "hang your Android off your X session" property from the README.

## Key exports / API
- Class `LiveMigrateEspressoWebTest`, `@RunWith(AndroidJUnit4::class)`, one test:
  - `receiveMigratedCoolTerminalAndInteractViaEspressoWeb()`:
    1. Waits up to 45 s (300 ms poll) on `CardsActivity.instance.cardWebView` for the hydrated terminal: JS reads `#terminal-screen` + `#blob-badge` text (joined `|||`) and requires both `LAPTOP_PTY_OK:4242` and `DESKTOP_PTY_AFTER:5000` (`MIGRATE_SECRET` exported as 4242 on user-laptop; desktop hop evaluates `4242+758`).
    2. Espresso Web assertions: `#terminal-screen` contains both strings; `#in-blob-badge` and `#out-blob-badge` each contain `nat=0x` and `bus=0x` (NATted vs bus blob IDs).
    3. Espresso Web interaction: clears `#cmd-input`, types `echo "ATD_ESPRESSO_WEB_OK:$((MIGRATE_SECRET + 1580))"`, clicks `#send-btn`.
    4. Waits up to 12 s (250 ms poll) for `#terminal-screen` to contain `ATD_ESPRESSO_WEB_OK:5822` (`4242+1580`), then re-asserts it via Espresso Web.
- Setup/teardown:
  - `setUp()` — reads instrumentation args `serverUrl` (default `http://127.0.0.1:12358`) and `hostname` (default `user-phone`); `XIntentTransport.disconnectWebSocket()`; sets `XIntentPreferences.setServerUrl`/`setHostname`; launches `CardsActivity` with `EXTRA_APP_NAME="intent-test-card"`, `EXTRA_CARD_NAME="index"`; then `XIntentClient.connectWebSocket(context)`.
  - `tearDown()` — `XIntentTransport.disconnectWebSocket(context)` and closes the `ActivityScenario`.
- Helper `evaluateInWebView(jsExpression)` — runs JS on the main thread via `runOnMainSync` against `CardsActivity.instance.cardWebView`, waiting 3 s on a `CountDownLatch`.

## Dependencies
- Imports: `android.content.Intent`, `androidx.test.core.app.{ActivityScenario, ApplicationProvider}`, `androidx.test.espresso.web.{assertion.WebViewAssertions.webMatches, sugar.Web.onWebView, webdriver.DriverAtoms.{clearElement, findElement, getText, webClick, webKeys, Locator}}`, `androidx.test.ext.junit.runners.AndroidJUnit4`, `androidx.test.platform.app.InstrumentationRegistry`, `org.hamcrest.CoreMatchers.containsString`, `org.junit.{After, Assert.assertTrue, Before, Test, runner.RunWith}`, `java.util.concurrent.{CountDownLatch, TimeUnit, atomic.AtomicReference}`.
- References (same package, no import): `CardsActivity` (`EXTRA_APP_NAME`, `EXTRA_CARD_NAME`, `instance`, `cardWebView`), `config.XIntentPreferences` (`setServerUrl`, `setHostname`), `net.XIntentTransport` (`disconnectWebSocket`), `XIntentClient` (`connectWebSocket`); the card under test is `cool-terminal/index.html` (element IDs `terminal-screen`, `blob-badge`, `in-blob-badge`, `out-blob-badge`, `cmd-input`, `send-btn`).
- Used by: `tests/test_atd_espresso_live_migrate.js` launches `org.xintent.flammenwerfer.LiveMigrateEspressoWebTest#receiveMigratedCoolTerminalAndInteractViaEspressoWeb` via `adb ... am instrument`; also listed in `modules` inventory.

## Notes
- **Requires a live 3-hop environment**: the orchestrator's matchbox HTTP bridge on port **12358** (default `PORT`/`XINTENT_PORT` in the JS test — distinct from the app's `10.0.2.2:12345` default), cool-terminal PTYs on user-laptop/user-desktop, and the ATD emulator AVD (`flammenwerfer_atd`). Running the test standalone without that stack will hang to the 45 s timeout and fail.
- **Mutates app preferences**: `serverUrl` is pointed at `127.0.0.1:12358` and hostname at `user-phone` for the run; `tearDown` disconnects the WebSocket but does not restore the previous server URL.
- The `nat=0x`/`bus=0x` badge assertions are the on-device check of the monorepo rule that XBlobs must be natted at bridges/runtimes for migrated XHtml cards and only sent in message blob fields.
- Long timeouts by design: 45 s for migration hydration, 12 s for PTY round-trip — the test is the slowest thing in the androidTest suite.
