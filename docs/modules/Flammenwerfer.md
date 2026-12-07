# Flammenwerfer — Android bridge app that hangs the phone off the X session

## Overview
Flammenwerfer is the Android client ("bridge app" / "enclave") of the matchbox202x platform, the mobile side of the XINTENT bus. It attaches an Android device to an X11 session bus so the phone can display desktop XHtml "web cards" in a WebView, play XAUDIO, act as a system TTS sink, receive files the desktop sends (`ui.Copy` / `fs.SendTo` incoming data transfers, surfaced as an Android notification with a Save/Share/Copy screen), and exchange XINTENT intents and XBLOBs with the desktop. It is the on-phone half of the "personal distributed computing" onboarding in the README. Single `:app` module, package `org.xintent.flammenwerfer`, version 0.1.6.

## Key files
- `Flammenwerfer/settings.gradle.kts` — Gradle settings; centralizes repository policy and registers the `:app` module.
- `Flammenwerfer/build.gradle.kts` — Root build script; pins AGP + Kotlin Compose plugins (`apply false`).
- `Flammenwerfer/gradle.properties` — Gradle daemon JVM heap (2 GB) and Kotlin code style.
- `Flammenwerfer/gradlew` — POSIX Gradle Wrapper bootstrap (drives Gradle 9.6.0).
- `Flammenwerfer/gradlew.bat` — Windows Gradle Wrapper bootstrap.
- `Flammenwerfer/gradle/wrapper/gradle-wrapper.properties` — Pins Gradle 9.6.0 distribution + SHA-256.
- `Flammenwerfer/gradle/libs.versions.toml` — Version catalog (AGP 9.4.1, Kotlin 2.2.10, okhttp 4.12.0, Compose BOM).
- `Flammenwerfer/gradle/gradle-daemon-jvm.properties` — Pins JDK 25 daemon toolchain (foojay download URLs).
- `Flammenwerfer/.gitignore` — Project-root gitignore (IDE/Gradle caches).
- `Flammenwerfer/app/.gitignore` — Ignores the `app/build` output directory.
- `Flammenwerfer/app/build.gradle.kts` — `:app` build: namespace, min/target SDK 24/35, R8 minify, Compose, okhttp, test deps.
- `Flammenwerfer/org.xintent.flammenwerfer.yml` — F-Droid recipe/metadata that builds the release APK (v0.1.6).
- `Flammenwerfer/resize_icon.py` — One-off Pillow script regenerating mipmap launcher icons (hardcoded paths).
- `Flammenwerfer/app/src/main/AndroidManifest.xml` — Permissions + activity/provider/service wiring (TTS, card, documents).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentClient.kt` — Facade singleton: connection, config accessors, shared models, re-exports.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDispatcher.kt` — Intent routing engine: WS frames to local handlers + outbound HTTP intents.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainActivity.kt` — Launcher activity hosting the settings/diagnostics Compose screen.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainScreenSupport.kt` — Compose UI sections (routing, transport status, cards, test harness).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsActivity.kt` — WebView card host; local intent handlers; pinning/migration.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsWebViewSupport.kt` — WebView config + `CardScreen`; JS injection; local TTS/clipboard/file handlers.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentJSBridge.kt` — `@JavascriptInterface` object exposed to cards as `window.XIntentNative`.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentActivity.kt` — Share-sheet activity (GET_CONTENT / SEND / SEND_MULTIPLE).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentController.kt` — suspend share/pick/transcode operations.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaActivity.kt` — "Play On…" media activity.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaController.kt` — Media URI/metadata resolution, target discovery, play/transcode dispatch.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ProcessTextActivity.kt` — `ACTION_PROCESS_TEXT` handler for text-menu actions 1/2/3.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/IncomingTransferManager.kt` — Incoming data-transfer engine: queues `ui.Copy`/`fs.SendTo` transfers, downloads XBLOBs to the cache, posts the notification, and offers save/share/copy actions.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/DataTransferActivity.kt` — Compose "Incoming Data Transfer" screen (file summary, download progress, Save/Share/Copy/Dismiss).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentTextToSpeechService.kt` — Custom `TextToSpeechService` forwarding to the `ui.TextToSpeech` intent.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDocumentsProvider.kt` — `DocumentsProvider` exposing the desktop as "XIntent Desktop" (+ hold-open variant).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCardService.kt` — Foreground service pinning cards (wake + WiFi locks).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCatalogParser.kt` — Parses `/api/tags` catalog into SendTo/media/card targets.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/XIntentPreferences.kt` — SharedPreferences config + TOML manifest generation.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/BridgeRegistry.kt` — Multi-bridge target resolution: app→bridge catalog ownership plus resolution of target app / `remote:` routing mode / explicit bridge into a `BridgeConfig`.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/core/XIntentLogManager.kt` — In-memory ring-buffer log (last 30) mirrored to logcat.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/net/XIntentTransport.kt` — OkHttp WebSocket + UDP wake listener; advertise/deadvertise.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/protocol/XIntentProtocolParser.kt` — Wire-format parsers (blob ID, NNJSON, multipart, audio bytes).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XIntentBlobClient.kt` — XBLOB upload/download/unlink HTTP client (`/xblob`).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XBlobNatManager.kt` — XBLOB NAT table: virtual blob ids ↔ origin descriptors with per-bridge replica ids; direct-pull with hairpin streaming fallback for cross-bridge intent payloads.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/audio/LocalAudioPlayer.kt` — Local XAudio sink playing XBlobs via MediaPlayer.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Theme.kt` — `FlammenwerferTheme` Composable (Material3, dynamic color).
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Color.kt` — Color palette constants.
- `Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Type.kt` — Typography definition.
- `Flammenwerfer/app/src/main/assets/xintent_bridge.js` — JS runtime injected into cards (`window.xintent`/`xaudio`/`xhtml`).
- `Flammenwerfer/app/src/main/keepRules/rules.keep` — R8 keep rules for the JS bridge + client models.
- `Flammenwerfer/app/src/main/res/values/colors.xml` — (Unused) template color palette.
- `Flammenwerfer/app/src/main/res/values/themes.xml` — `Theme.Flammenwerfer` + `Theme.ProcessTextTranslucent`.
- `Flammenwerfer/app/src/main/res/values/strings.xml` — `app_name` string.
- `Flammenwerfer/app/src/main/res/xml/file_paths.xml` — FileProvider path mappings.
- `Flammenwerfer/app/src/main/res/xml/network_security_config.xml` — Cleartext allow-list (localhost / 127.0.0.1 / 10.0.2.2).
- `Flammenwerfer/app/src/main/res/xml/backup_rules.xml` — Full-backup rules (currently empty).
- `Flammenwerfer/app/src/main/res/xml/data_extraction_rules.xml` — Data-extraction rules (currently empty).
- `Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/ExampleUnitTest.kt` — Template host-side unit test.
- `Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/XIntentClientTest.kt` — Host-side tests of XIntentClient protocol helpers.
- `Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/IncomingTransferManagerTest.kt` — Host-side tests of transfer JSON parsing, file-name/MIME inference, and Content-Disposition filename parsing.
- `Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/MultiBridgeAndNatTest.kt` — Host-side tests of multi-bridge resolution, catalog-merge collision disambiguation, and XBLOB NAT (virtual ids, pull→pipe fallback, replica caching).
- `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ExampleInstrumentedTest.kt` — Instrumented identity/advertising tests.
- `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/LiveMigrateEspressoWebTest.kt` — 3-hop live-migration E2E test.
- `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/DataTransferInstrumentedTest.kt` — Instrumented tests of the incoming data-transfer manager + screen.
- `Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ProcessTextBibleEspressoTest.kt` — Espresso test: long-tap `[Mt 28:20]` → "XIntent Action 2" → cool-bible fills the textbox.

## Architecture / how it works
Flammenwerfer is a single Gradle `:app` module built with AGP 9.4.1 / Kotlin 2.2.10 / Compose, with okhttp as the only non-AndroidX runtime dependency powering the session-bus transport. `XIntentPreferences` (SharedPreferences) is the single source of truth every layer reads: bridge URL, hostname, UDP wake port, target apps, routing policies, and the generated TOML capability manifest. `XIntentTransport` implements a "zero active WebSockets when idle" model: the phone listens on a UDP wake port and opens an OkHttp WebSocket to the bridge (`/xaudio?XAudioSink=<name>`, subprotocol `message-http`) only on demand, sending `bridge.Advertise` on connect and `bridge.Deadvertise` on disconnect so the X session tracks membership. `XIntentClient` is the facade that wires the WS receive path into `XIntentDispatcher`, which routes incoming intent frames to local Android handlers (XAudio playback, TTS, live-migrate/load-card) and exposes suspend functions for outbound intents over HTTP (`/intent/<ns>/<action>`). Binary payloads travel as XBLOBs: `XIntentBlobClient` uploads them via `PUT /xblob` and references the returned id by header, honoring the monorepo rule that blobs ride only in message blob fields. The WebView card stack (`CardsActivity` + `CardsWebViewSupport` + `XIntentJSBridge` + `xintent_bridge.js`) injects a JS bridge so plain HTML/JS cards can send intents, play audio, and live-migrate without recompiling Kotlin. `XIntentCatalogParser` reads `/api/tags` so every picker only offers targets the desktop actually advertises. Incoming data transfers close the loop on the XBLOB rule from the phone side: a `ui.Copy` / `fs.SendTo` frame arriving over the WebSocket is routed by `XIntentDispatcher.handleWsDataTransfer` to `IncomingTransferManager`, which parses the frame (blob id vs. inline text/bytes), stores it in an in-memory queue, and posts a high-importance notification on channel `flammenwerfer_data_transfer_channel`; the frame is acked with the matching `<intent>Response` only to confirm the notification was posted. Tapping the notification opens `DataTransferActivity` (singleTop, non-exported), which lazily materializes the transfer — `IncomingTransferManager.materializeTransfer` downloads the referenced XBLOB via `XIntentBlobClient.downloadXBlob` into `cacheDir/incoming_transfers/<id>/`, prunes the cache to the 20 newest dirs, and unlinks the remote blob once the bytes are on disk — then offers Save (SAF `ACTION_CREATE_DOCUMENT`), Share (`FileProvider`/`ACTION_SEND`), Copy to clipboard, or Dismiss.

### Multi-bridge connections & XBLOB NAT
Flammenwerfer can now hang off multiple bridges at once (e.g. both `user-desktop` and `user-laptop`), per the "XBlob Bridge-to-Bridge Transfer Protocols" section of `polyfills.md`. Three new pieces make it work:

- **Multi-bridge config & connections.** `XIntentPreferences` stores an ordered `List<BridgeConfig>` (`id`, `name`, `url`, `active`, plus `normalizedUrl`) instead of a single server URL; the legacy single-URL prefs are migrated into the list on first read (`getBridges` falls back to one synthetic bridge from the old keys). `XIntentTransport` keeps one `BridgeSession` per bridge in a `ConcurrentHashMap`: `connectBridge` / `connectAllBridges` open a per-bridge WebSocket (`<url>` → `ws(s)://…/xaudio?XAudioSink=<name>`, subprotocol `message-http`), each with its own state, advertise/deadvertise, and exponential-backoff reconnect; UDP wake now connects all active bridges, and legacy `connectWebSocket`/`disconnectWebSocket` map onto connect-all/disconnect-all.
- **Target resolution (`BridgeRegistry`).** With more than one bus, "which bridge gets this intent?" is explicit. `XIntentCatalogParser.mergeTagsResponses` merges each bridge's `/api/tags` catalog, disambiguates colliding app ids with a `bridge.name:appId` prefix (and suffixes display names with `(bridge name)`), and records app→bridge ownership in `BridgeRegistry` (`replaceCatalogMappingsForBridge`). `BridgeRegistry.resolveTargetBridge` then resolves an outbound target in order: `remote:<bridge>` routing mode → target app name/id → `host:app` prefix → catalog ownership → explicit fallback bridge → first active bridge → synthesized default. `XIntentDispatcher` (cross-bridge forwarding, `fs.SendTo`/`fs.PickFile`, audio/TTS), `CardsActivity` (`resolveBridgeByIdOrUrl` for the launched card's origin bridge), and `XIntentJSBridge` (`shouldRouteCrossBridge` for cards) all resolve through it.
- **XBLOB NAT (`XBlobNatManager`).** A card's blob fields carry plain 32-bit ids, so a payload crossing from origin bridge A to target bridge B must have those ids re-materialized on B. `XBlobNatManager` keeps the NAT table: `registerRemoteBlob`/`resolveEntry` assign each `(originBridge, originBlobId)` an opaque virtual id starting at `VIRTUAL_BLOB_ID_BASE` (`0x10000001`, above the 32-bit range, so it can never collide with a real bus-local id). `materializeForBridge` implements the pull-then-hairpin fallback: if the origin is already the target (by id or URL) it returns the origin id unchanged; otherwise it first tries the direct-pull fast path (`POST <target>/xblob/pull` with `{sourceHost, sourceBridgeUrl, sourceBlobId, type, name, size}` via `XIntentBlobClient.requestDirectPull`), and only when the far bridge answers 501/502-class (or the request fails) does it fall back to hairpin push — `XIntentBlobClient.pipeXBlob` streaming `GET <origin>/xblob/<id>` → `PUT <target>/xblob` with provenance headers `X-Origin-Host` / `X-Origin-Blob-Id` / `X-Origin-Bridge-Url`. The far-local id lands in the entry's `replicas[targetBridgeId]` map and is reused for subsequent intents, so a blob crosses the bridge once. `natIntentPayloadBlobs` applies this to a deep copy of the intent JSON, rewriting scalar blob fields (`dataBlob`, `data_blob`, `blobId`, `stateBlob`) and the `blob` field (scalar or nested `id`/`blobId`/`dataBlob`); `XIntentDispatcher.dispatchCrossBridgeIntent` is the production call site and re-reads the rewritten id as the `X-Attached-Blob-Id` header. Both transfer hooks (`directPullHandler`, `pipeHandler`) are `@Volatile` vars defaulting to the `XIntentBlobClient` implementations, so `MultiBridgeAndNatTest` exercises the whole fallback/caching logic with counting fakes and zero network.

## Run / build / test
- Build: from `Flammenwerfer/`, `./gradlew :app:assembleRelease` (or `assembleDebug`); the wrapper fetches Gradle 9.6.0 and provisions a JDK 25 daemon.
- Host unit tests: `./gradlew :app:test` (runs `XIntentClientTest` + `IncomingTransferManagerTest`, no device needed).
- Instrumented tests: `./gradlew :app:connectedAndroidTest` (needs a device/ATD emulator, `atdApi35` Pixel 6).
- Live-migration E2E (`LiveMigrateEspressoWebTest`) requires the external orchestrator `tests/test_atd_espresso_live_migrate.js`, a 3-hop stack, the matchbox HTTP bridge on port 12358, and the ATD AVD `flammenwerfer_atd`; launched via `adb ... am instrument`.
- Data-transfer E2E (`DataTransferInstrumentedTest`) is driven by the orchestrator `tests/test_atd_data_transfer.js`: it boots the headless `flammenwerfer_atd` AVD, starts the bridge on port 12358, launches the instrumented test, then sends a real `ui.Copy` text transfer and an `fs.SendTo` PNG transfer from the desktop via `final-copy-pro.js` (real X11 + XBLOB path) and asserts the phone advertises `ui.Copy`/`fs.SendTo` and handles both.
- PROCESS_TEXT Bible E2E (`ProcessTextBibleEspressoTest`) is driven by the orchestrator `tests/test_atd_process_text_bible.js`: long-taps `[Mt 28:20]` in a textbox on the ATD device, taps "XIntent Action 2", and asserts `cool-bible` pulls Matthew 28:20 into the textbox.
- Default bridge URL `http://10.0.2.2:12345` (Android emulator host-loopback to the matchbox HTTP bridge on port 12345); set the real bridge IP in `MainActivity` for a physical device. UDP wake port defaults to 12346.
- F-Droid: `org.xintent.flammenwerfer.yml` builds the `Flammenwerfer` subdir at a pinned commit and strips the root `package.json` in a prebuild step.

## Dependencies
- Depends on: the matchbox HTTP bridge / session bus (XINTENT/XBLOB/XAUDIO/XCHANNEL surfaces: `/intent/*`, `/api/tags`, `/xblob`, `/api/card-session`), okhttp, and the AndroidX/Compose stack.
- Depended on by: nothing in-repo (it is the terminal app); referenced externally by the F-Droid recipe and the E2E orchestrator.

## Notes
- Trust-all TLS: the transport builds a trust-all OkHttp client and the WebView auto-proceeds on SSL errors and allows mixed content — fine for a LAN bridge, not for untrusted networks.
- Cleartext HTTP/WS is permitted only to `localhost`/`127.0.0.1`/`10.0.2.2`; a real-device LAN bridge host needs its own cleartext entry.
- Release builds enable R8 minification; `keepRules/rules.keep` is required to keep the WebView JS bridge and `XIntentClient` models alive (release-only breakage if removed).
- `org.json:json:20231013` is a test-only dependency; on-device `org.json` is provided by Android.
- `resize_icon.py` has hardcoded `/home/user/matchbox202x/...` paths and is not portable.
- `minSdk = 24` (Android 7.0) is the floor; `compileSdk`/`targetSdk = 35`.
- `POST_NOTIFICATIONS` is a runtime permission on Android 13+ (API 33+); without it the incoming data-transfer notification is silently suppressed (`IncomingTransferManager.showTransferNotification` logs and returns `false`), so the save/share/copy flow only works once the user grants it.
- The incoming-transfer cache (`cacheDir/incoming_transfers/<transferId>/`) is pruned to the 20 newest dirs on each materialization; the remote XBLOB is unlinked exactly once (after download or on dismiss).
