# matchbox202x — File Documentation Index

One Markdown doc per source file, generated from the actual file contents.
Each doc lives at `files/<repo-relative-path>.md` and follows the same shape:
**Purpose → Role in the architecture → Key exports / API → Dependencies (Imports / Used by) → Notes.**

Binary, media, model, lock, and generated artifacts are intentionally not documented.

---

## Root entry points & shared config
- [`package.json`](files/package.json.md) — npm scripts / dependency manifest.
- [`send-intent.js`](files/send-intent.js.md) — CLI helper for sending XINTENT.
- [`final-copy-pro.js`](files/final-copy-pro.js.md) — final copy / send-to pipeline entry.
- [`cool-clips.js`](files/cool-clips.js.md) — clipboard/clips helper (root copy).
- [`cool-tts-mock.js`](files/cool-tts-mock.js.md) — mock TTS for tests/dev.
- [`modules`](files/modules.md) — ASCII manifest of module file paths.
- [`.gitignore`](files/.gitignore.md) — repo ignore rules.

## CI
- [`.github/workflows/build-apk.yml`](files/.github/workflows/build-apk.yml.md) — Android APK build pipeline.
- [`.github/workflows/test.yml`](files/.github/workflows/test.yml.md) — test pipeline.

## Core daemon & protocol layer
### xbus-daemon (session-bus daemon: XBLOB / XAUDIO / XCHANNEL / XINTENT)
- [`xbus-daemon/index.js`](files/xbus-daemon/index.js.md)
- [`xbus-daemon/matchbox.toml`](files/xbus-daemon/matchbox.toml.md)
- [`xbus-daemon/server.js`](files/xbus-daemon/server.js.md)
- [`xbus-daemon/xblob.js`](files/xbus-daemon/xblob.js.md)
- [`xbus-daemon/xblob-ops.js`](files/xbus-daemon/xblob-ops.js.md)
- [`xbus-daemon/xblob-topology.js`](files/xbus-daemon/xblob-topology.js.md)
- [`xbus-daemon/xblob-gc.js`](files/xbus-daemon/xblob-gc.js.md)
- [`xbus-daemon/xaudio.js`](files/xbus-daemon/xaudio.js.md)
- [`xbus-daemon/xchannel.js`](files/xbus-daemon/xchannel.js.md)
- [`xbus-daemon/xintent-router.js`](files/xbus-daemon/xintent-router.js.md)
- [`xbus-daemon/xintent-registry.js`](files/xbus-daemon/xintent-registry.js.md)
- [`xbus-daemon/xintent-policy.js`](files/xbus-daemon/xintent-policy.js.md)
- [`xbus-daemon/xintent-cleanup.js`](files/xbus-daemon/xintent-cleanup.js.md)
- [`xbus-daemon/toml-parser.js`](files/xbus-daemon/toml-parser.js.md)

### x11-promises (X11 / XINTENT protocol bindings, JS + Python)
- [`x11-promises/x11-promises.js`](files/x11-promises/x11-promises.js.md)
- [`x11-promises/x11_promises.py`](files/x11-promises/x11_promises.py.md)
- [`x11-promises/xintent.js`](files/x11-promises/xintent.js.md)
- [`x11-promises/xintent.py`](files/x11-promises/xintent.py.md)
- [`x11-promises/xintent_protocol.py`](files/x11-promises/xintent_protocol.py.md)
- [`x11-promises/xintent_xlib.py`](files/x11-promises/xintent_xlib.py.md)
- [`x11-promises/xintent-frames.js`](files/x11-promises/xintent-frames.js.md)
- [`x11-promises/xintent-blob-http.js`](files/x11-promises/xintent-blob-http.js.md)
- [`x11-promises/xintent_blob_http.py`](files/x11-promises/xintent_blob_http.py.md)
- [`x11-promises/xintent-at-rest.js`](files/x11-promises/xintent-at-rest.js.md)
- [`x11-promises/xintent_at_rest.py`](files/x11-promises/xintent_at_rest.py.md)

### cool-blob-host (standalone XBLOB data-plane daemon, multi-host over ssh -X)
- [`cool-blob-host/index.js`](files/cool-blob-host/index.js.md)
- [`cool-blob-host/matchbox.toml`](files/cool-blob-host/matchbox.toml.md)
- [`cool-blob-host/remote-fetch.js`](files/cool-blob-host/remote-fetch.js.md)
- [`cool-blob-host/ssh-mux.js`](files/cool-blob-host/ssh-mux.js.md)
- [`cool-blob-host/x11-prop-transport.js`](files/cool-blob-host/x11-prop-transport.js.md)
- [`cool-blob-host/alert.js`](files/cool-blob-host/alert.js.md)
- [`cool-blob-host/xres-pid.js`](files/cool-blob-host/xres-pid.js.md)
- [`cool-blob-host/xblob-globals.js`](files/cool-blob-host/xblob-globals.js.md)
- [`cool-blob-host/xblob-server.js`](files/cool-blob-host/xblob-server.js.md)
- [`cool-blob-host/routes/get.js`](files/cool-blob-host/routes/get.js.md)
- [`cool-blob-host/routes/post.js`](files/cool-blob-host/routes/post.js.md)
- [`cool-blob-host/routes/put.js`](files/cool-blob-host/routes/put.js.md)

### cool-notifications (ui.Alert handler: XINTENT → zenity dialog)
- [`cool-notifications/index.js`](files/cool-notifications/index.js.md)
- [`cool-notifications/matchbox.toml`](files/cool-notifications/matchbox.toml.md)

## HTTP bridges & intent routing
### cool-http-bridge
- [`cool-http-bridge/index.js`](files/cool-http-bridge/index.js.md)
- [`cool-http-bridge/conf.js`](files/cool-http-bridge/conf.js.md)
- [`cool-http-bridge/ws-server.js`](files/cool-http-bridge/ws-server.js.md)
- [`cool-http-bridge/server-globals.js`](files/cool-http-bridge/server-globals.js.md)
- [`cool-http-bridge/intent-helpers.js`](files/cool-http-bridge/intent-helpers.js.md)
- [`cool-http-bridge/route-app.js`](files/cool-http-bridge/route-app.js.md)
- [`cool-http-bridge/route-intent.js`](files/cool-http-bridge/route-intent.js.md)
- [`cool-http-bridge/route-xaudio.js`](files/cool-http-bridge/route-xaudio.js.md)
- [`cool-http-bridge/route-xblob.js`](files/cool-http-bridge/route-xblob.js.md)
- [`cool-http-bridge/package-registry.js`](files/cool-http-bridge/package-registry.js.md)
- [`cool-http-bridge/assets/matchbox202x.js`](files/cool-http-bridge/assets/matchbox202x.js.md)
- [`cool-http-bridge/test/services.test.js`](files/cool-http-bridge/test/services.test.js.md)

### cool-intent-router
- [`cool-intent-router/index.js`](files/cool-intent-router/index.js.md)
- [`cool-intent-router/xsecure.js`](files/cool-intent-router/xsecure.js.md)
- [`cool-intent-router/matchbox.toml`](files/cool-intent-router/matchbox.toml.md)

### paperclip-intents (Clippy-style XINTENT policy router)
- [`paperclip-intents/index.js`](files/paperclip-intents/index.js.md)
- [`paperclip-intents/matchbox.toml`](files/paperclip-intents/matchbox.toml.md)

### purple-monkey-intents (BonziBuddy-style XINTENT policy router + mascot)
- [`purple-monkey-intents/index.js`](files/purple-monkey-intents/index.js.md)
- [`purple-monkey-intents/mascot-window.js`](files/purple-monkey-intents/mascot-window.js.md)
- [`purple-monkey-intents/sprite.js`](files/purple-monkey-intents/sprite.js.md)
- [`purple-monkey-intents/matchbox.toml`](files/purple-monkey-intents/matchbox.toml.md)

### cool-service-lighter (intent dispatch + process supervision)
- [`cool-service-lighter/index.js`](files/cool-service-lighter/index.js.md)
- [`cool-service-lighter/daemon-launcher.js`](files/cool-service-lighter/daemon-launcher.js.md)
- [`cool-service-lighter/intent-dispatcher.js`](files/cool-service-lighter/intent-dispatcher.js.md)
- [`cool-service-lighter/intent-registry.js`](files/cool-service-lighter/intent-registry.js.md)
- [`cool-service-lighter/process-supervisor.js`](files/cool-service-lighter/process-supervisor.js.md)
- [`cool-service-lighter/file-picker.js`](files/cool-service-lighter/file-picker.js.md)
- [`cool-service-lighter/xaudio-node.js`](files/cool-service-lighter/xaudio-node.js.md)
- [`cool-service-lighter/test/provides.test.js`](files/cool-service-lighter/test/provides.test.js.md)

### server-tools (shared HTTP utilities)
- [`server-tools/index.js`](files/server-tools/index.js.md)
- [`server-tools/http-errors.js`](files/server-tools/http-errors.js.md)
- [`server-tools/logger.js`](files/server-tools/logger.js.md)
- [`server-tools/nnjson-stream.js`](files/server-tools/nnjson-stream.js.md)

## Cards (XHtml / matchbox apps)
- **cool-amp** — [`index.html`](files/cool-amp/index.html.md), [`matchbox.toml`](files/cool-amp/matchbox.toml.md)
- **cool-bible** — [`bible.js`](files/cool-bible/bible.js.md), [`index.js`](files/cool-bible/index.js.md), [`matchbox.toml`](files/cool-bible/matchbox.toml.md)
- **cool-clips** — [`clipboard-handlers.js`](files/cool-clips/clipboard-handlers.js.md), [`cool-clips.js`](files/cool-clips/cool-clips.js.md), [`matchbox.toml`](files/cool-clips/matchbox.toml.md)
- **cool-terminal** — [`index.html`](files/cool-terminal/index.html.md), [`index.js`](files/cool-terminal/index.js.md), [`matchbox.toml`](files/cool-terminal/matchbox.toml.md)
- **cool-xhtml-runtime** — [`index.html`](files/cool-xhtml-runtime/index.html.md), [`index.js`](files/cool-xhtml-runtime/index.js.md), [`matchbox.toml`](files/cool-xhtml-runtime/matchbox.toml.md)
- **intent-test-card** — [`index.html`](files/intent-test-card/index.html.md), [`matchbox.toml`](files/intent-test-card/matchbox.toml.md)
- **cool-ebooks** — [`index.html`](files/cool-ebooks/index.html.md), [`js/app.js`](files/cool-ebooks/js/app.js.md), [`js/reader.js`](files/cool-ebooks/js/reader.js.md), [`js/tags.js`](files/cool-ebooks/js/tags.js.md), [`js/tts.js`](files/cool-ebooks/js/tts.js.md), [`js/debug.js`](files/cool-ebooks/js/debug.js.md), [`matchbox.toml`](files/cool-ebooks/matchbox.toml.md)

## Media / speech services
### cool-tts (Python TTS engine)
- [`cool-tts/cool-tts.py`](files/cool-tts/cool-tts.py.md)
- [`cool-tts/main.py`](files/cool-tts/main.py.md)
- [`cool-tts/xintent.py`](files/cool-tts/xintent.py.md)
- [`cool-tts/make_wavs/make_wavs.py`](files/cool-tts/make_wavs/make_wavs.py.md)
- [`cool-tts/make_wavs/conf.py`](files/cool-tts/make_wavs/conf.py.md)
- [`cool-tts/make_wavs/logger.py`](files/cool-tts/make_wavs/logger.py.md)
- [`cool-tts/make_wavs/__init__.py`](files/cool-tts/make_wavs/__init__.py.md)
- [`cool-tts/make_wavs/__main__.py`](files/cool-tts/make_wavs/__main__.py.md)
- [`cool-tts/make_wavs/tts/__init__.py`](files/cool-tts/make_wavs/tts/__init__.py.md)
- [`cool-tts/make_wavs/tts/tts_kokoro.py`](files/cool-tts/make_wavs/tts/tts_kokoro.py.md)
- [`cool-tts/make_wavs/tts/tts_piper.py`](files/cool-tts/make_wavs/tts/tts_piper.py.md)
- [`cool-tts/make_wavs/tts/tts_qwen3.py`](files/cool-tts/make_wavs/tts/tts_qwen3.py.md)
- [`cool-tts/make_wavs/tts/tts_reverb.py`](files/cool-tts/make_wavs/tts/tts_reverb.py.md)
- [`cool-tts/tests/test_tts.py`](files/cool-tts/tests/test_tts.py.md)
- [`cool-tts/pyproject.toml`](files/cool-tts/pyproject.toml.md)
- [`cool-tts/matchbox.toml`](files/cool-tts/matchbox.toml.md)

### cool-transcoder
- [`cool-transcoder/cool_transcoder.py`](files/cool-transcoder/cool_transcoder.py.md)
- [`cool-transcoder/transcoder_helpers.py`](files/cool-transcoder/transcoder_helpers.py.md)
- [`cool-transcoder/pyproject.toml`](files/cool-transcoder/pyproject.toml.md)
- [`cool-transcoder/matchbox.toml`](files/cool-transcoder/matchbox.toml.md)

### dlna-bridge
- [`dlna-bridge/dlna_http_server.py`](files/dlna-bridge/dlna_http_server.py.md)
- [`dlna-bridge/dlna_media_manager.py`](files/dlna-bridge/dlna_media_manager.py.md)
- [`dlna-bridge/dlna_probe.py`](files/dlna-bridge/dlna_probe.py.md)
- [`dlna-bridge/dlna_soap.py`](files/dlna-bridge/dlna_soap.py.md)
- [`dlna-bridge/dlna_xintent_bridge.py`](files/dlna-bridge/dlna_xintent_bridge.py.md)
- [`dlna-bridge/xintent_bridge.py`](files/dlna-bridge/xintent_bridge.py.md)
- [`dlna-bridge/pyproject.toml`](files/dlna-bridge/pyproject.toml.md)
- [`dlna-bridge/matchbox.toml`](files/dlna-bridge/matchbox.toml.md)

## C core
### xoss (X11 overlay / GL core, C)
- [`xoss/libxoss.c`](files/xoss/libxoss.c.md)
- [`xoss/xoss.c`](files/xoss/xoss.c.md)
- [`xoss/xoss_internal.h`](files/xoss/xoss_internal.h.md)
- [`xoss/xoss_ioctl.h`](files/xoss/xoss_ioctl.h.md)
- [`xoss/test_glquake_sim.c`](files/xoss/test_glquake_sim.c.md)
- [`xoss/Makefile`](files/xoss/Makefile.md)

### js-loader (QuickJS embedding / C loader)
- [`js-loader/loading-test.c`](files/js-loader/loading-test.c.md)
- [`js-loader/quickjs-bundle-prototype.c`](files/js-loader/quickjs-bundle-prototype.c.md)

## Desktop integration
- **xdg-portal-bridge** — [`xintent-portal-daemon.py`](files/xdg-portal-bridge/xintent-portal-daemon.py.md), [`portal_helpers.py`](files/xdg-portal-bridge/portal_helpers.py.md), [`install.sh`](files/xdg-portal-bridge/install.sh.md), [`portals.conf`](files/xdg-portal-bridge/portals.conf.md), [`portals/xintent.portal`](files/xdg-portal-bridge/portals/xintent.portal.md), [`xdg-portal-bridge.service`](files/xdg-portal-bridge/xdg-portal-bridge.service.md), [`pyproject.toml`](files/xdg-portal-bridge/pyproject.toml.md)
- **desktop-integrations** — [`final-copy-pro.nemo_action`](files/desktop-integrations/final-copy-pro.nemo_action.md)

## Flammenwerfer (Android client, Kotlin)
### App: main entry & intent handling
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainActivity.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainActivity.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainScreenSupport.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainScreenSupport.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentActivity.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentActivity.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentController.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/SendIntentController.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDispatcher.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDispatcher.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentClient.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentClient.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentJSBridge.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentJSBridge.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCatalogParser.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCatalogParser.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/IncomingTransferManager.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/IncomingTransferManager.kt.md)

### App: cards & media activities
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsActivity.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsActivity.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsWebViewSupport.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/CardsWebViewSupport.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaActivity.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaActivity.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaController.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/PlayMediaController.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ProcessTextActivity.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ProcessTextActivity.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/DataTransferActivity.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/DataTransferActivity.kt.md)

### App: services, providers & audio
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCardService.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCardService.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDocumentsProvider.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentDocumentsProvider.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentTextToSpeechService.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentTextToSpeechService.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XIntentBlobClient.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XIntentBlobClient.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XBlobNatManager.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/storage/XBlobNatManager.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/audio/LocalAudioPlayer.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/audio/LocalAudioPlayer.kt.md)

### App: net, protocol, config, core, theme
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/net/XIntentTransport.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/net/XIntentTransport.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/protocol/XIntentProtocolParser.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/protocol/XIntentProtocolParser.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/XIntentPreferences.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/XIntentPreferences.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/BridgeRegistry.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/BridgeRegistry.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/core/XIntentLogManager.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/core/XIntentLogManager.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Color.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Color.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Theme.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Theme.kt.md)
- [`Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Type.kt`](files/Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Type.kt.md)

### App: manifest, assets & resources
- [`Flammenwerfer/app/src/main/AndroidManifest.xml`](files/Flammenwerfer/app/src/main/AndroidManifest.xml.md)
- [`Flammenwerfer/app/src/main/assets/xintent_bridge.js`](files/Flammenwerfer/app/src/main/assets/xintent_bridge.js.md)
- [`Flammenwerfer/app/src/main/keepRules/rules.keep`](files/Flammenwerfer/app/src/main/keepRules/rules.keep.md)
- [`Flammenwerfer/app/src/main/res/values/colors.xml`](files/Flammenwerfer/app/src/main/res/values/colors.xml.md)
- [`Flammenwerfer/app/src/main/res/values/strings.xml`](files/Flammenwerfer/app/src/main/res/values/strings.xml.md)
- [`Flammenwerfer/app/src/main/res/values/themes.xml`](files/Flammenwerfer/app/src/main/res/values/themes.xml.md)
- [`Flammenwerfer/app/src/main/res/xml/backup_rules.xml`](files/Flammenwerfer/app/src/main/res/xml/backup_rules.xml.md)
- [`Flammenwerfer/app/src/main/res/xml/data_extraction_rules.xml`](files/Flammenwerfer/app/src/main/res/xml/data_extraction_rules.xml.md)
- [`Flammenwerfer/app/src/main/res/xml/file_paths.xml`](files/Flammenwerfer/app/src/main/res/xml/file_paths.xml.md)
- [`Flammenwerfer/app/src/main/res/xml/network_security_config.xml`](files/Flammenwerfer/app/src/main/res/xml/network_security_config.xml.md)

### App: build & Gradle
- [`Flammenwerfer/build.gradle.kts`](files/Flammenwerfer/build.gradle.kts.md)
- [`Flammenwerfer/settings.gradle.kts`](files/Flammenwerfer/settings.gradle.kts.md)
- [`Flammenwerfer/gradle.properties`](files/Flammenwerfer/gradle.properties.md)
- [`Flammenwerfer/app/build.gradle.kts`](files/Flammenwerfer/app/build.gradle.kts.md)
- [`Flammenwerfer/gradle/libs.versions.toml`](files/Flammenwerfer/gradle/libs.versions.toml.md)
- [`Flammenwerfer/gradle/wrapper/gradle-wrapper.properties`](files/Flammenwerfer/gradle/wrapper/gradle-wrapper.properties.md)
- [`Flammenwerfer/gradle/gradle-daemon-jvm.properties`](files/Flammenwerfer/gradle/gradle-daemon-jvm.properties.md)
- [`Flammenwerfer/gradlew`](files/Flammenwerfer/gradlew.md)
- [`Flammenwerfer/gradlew.bat`](files/Flammenwerfer/gradlew.bat.md)
- [`Flammenwerfer/org.xintent.flammenwerfer.yml`](files/Flammenwerfer/org.xintent.flammenwerfer.yml.md)
- [`Flammenwerfer/resize_icon.py`](files/Flammenwerfer/resize_icon.py.md)

### App: tests
- [`Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/ExampleUnitTest.kt`](files/Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/ExampleUnitTest.kt.md)
- [`Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/XIntentClientTest.kt`](files/Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/XIntentClientTest.kt.md)
- [`Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/IncomingTransferManagerTest.kt`](files/Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/IncomingTransferManagerTest.kt.md)
- [`Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/MultiBridgeAndNatTest.kt`](files/Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/MultiBridgeAndNatTest.kt.md)
- [`Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ExampleInstrumentedTest.kt`](files/Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ExampleInstrumentedTest.kt.md)
- [`Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/LiveMigrateEspressoWebTest.kt`](files/Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/LiveMigrateEspressoWebTest.kt.md)
- [`Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/DataTransferInstrumentedTest.kt`](files/Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/DataTransferInstrumentedTest.kt.md)
- [`Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ProcessTextBibleEspressoTest.kt`](files/Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ProcessTextBibleEspressoTest.kt.md)

### App: ignore rules
- [`Flammenwerfer/.gitignore`](files/Flammenwerfer/.gitignore.md)
- [`Flammenwerfer/app/.gitignore`](files/Flammenwerfer/app/.gitignore.md)

## Tests (root `tests/`)
- [`tests/run_all_tests.sh`](files/tests/run_all_tests.sh.md) — master runner (order + ports).
- [`tests/mock-tts.js`](files/tests/mock-tts.js.md)
- [`tests/test-e2e-pipeline.js`](files/tests/test-e2e-pipeline.js.md)
- [`tests/test-xblob.js`](files/tests/test-xblob.js.md)
- [`tests/test-flammenwerfer-dlna.js`](files/tests/test-flammenwerfer-dlna.js.md)
- [`tests/test_atd_data_transfer.js`](files/tests/test_atd_data_transfer.js.md)
- [`tests/test_atd_espresso_live_migrate.js`](files/tests/test_atd_espresso_live_migrate.js.md)
- [`tests/test_atd_process_text_bible.js`](files/tests/test_atd_process_text_bible.js.md)
- [`tests/test_cool_blob_host_standalone.js`](files/tests/test_cool_blob_host_standalone.js.md)
- [`tests/test_cool_terminal.js`](files/tests/test_cool_terminal.js.md)
- [`tests/test_cool_terminal_live_migrate.js`](files/tests/test_cool_terminal_live_migrate.js.md)
- [`tests/test_fd_rights_python.py`](files/tests/test_fd_rights_python.py.md)
- [`tests/test_final_copy_send_to.js`](files/tests/test_final_copy_send_to.js.md)
- [`tests/test_intent_routing_policies.js`](files/tests/test_intent_routing_policies.js.md)
- [`tests/test_readablestream_blob_promotion.py`](files/tests/test_readablestream_blob_promotion.py.md)
- [`tests/test_transcode_mock_flammenwerfer.js`](files/tests/test_transcode_mock_flammenwerfer.js.md)
- [`tests/test_transcode_pipeline.py`](files/tests/test_transcode_pipeline.py.md)
- [`tests/test_transcode_real_final_copy_pro.js`](files/tests/test_transcode_real_final_copy_pro.js.md)
- [`tests/test_xblob_numa_multihop.js`](files/tests/test_xblob_numa_multihop.js.md)
- [`tests/test_xhtml_live_migrate.js`](files/tests/test_xhtml_live_migrate.js.md)
- [`tests/test_zero_copy_append_paste.js`](files/tests/test_zero_copy_append_paste.js.md)

---
**Total: 229 per-file docs** (excludes binary/media/model/lock/generated artifacts).
