# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/XIntentPreferences.kt

## Purpose
SharedPreferences-backed configuration store for the Flammenwerfer client: bridge endpoint, identity, routing policies, and per-action target apps.

## Role in the architecture
The single source of truth every other layer reads: `XIntentTransport` (bridge URL, advertised name, manifest, UDP port), the dispatcher (target apps, default remote device), the JS bridge (routing modes), the catalog parser (server URL), and the audio player. It also generates the TOML capability `manifest` that the app advertises via `bridge.Advertise` so the X session knows which intents the Android enclave handles.

## Key exports / API
- `object XIntentPreferences`:
  - Defaults: `DEFAULT_SERVER_URL = "http://10.0.2.2:12345"` (emulator host loopback), `DEFAULT_HOSTNAME = "user-phone"`, `DEFAULT_UDP_PORT = 12346`, `DEFAULT_REMOTE_DEVICE = "user-desktop"`.
  - `get/setServerUrl` (trims, strips trailing `/`), `get/setHostname`, `get/setUdpPort`, `get/setDefaultRemoteDevice` (blank input falls back to the default).
  - `getAdvertisedName()` → `<hostname>:flammenwerfer`.
  - `getManifest()`: TOML string declaring `[computer]`, `[app]`, `[intents]` (`ui.Copy`, `ui.Paste`, `ui.TextToSpeech`, `fs.PickFile`, `fs.SendTo`, `xhtml.LoadCard`, `xhtml.LiveMigrate`, `sys.LiveMigrate`), and `[XAudioSink]`.
  - Routing modes (string, with legacy-bool fallback): `get/setAudioRoutingMode` (legacy `use_local_audio`, local mode `doLocalAudioCapture`, default local), `get/setTtsRoutingMode` (default normal), `get/setClipboardRoutingMode`, `get/setFsRoutingMode`.
  - `isLocalAudioEnabled` / `isLocalTtsEnabled` convenience predicates.
  - `get/setTargetApp(context, actionIndex)` (per-index `target_app_action_<index>` keys; defaults: action 2 → `cool-bible`, others → `cool-clips`), `get/setTtsTargetApp` (default `cool-tts`).
- Prefs file name: `xintent_prefs`.

## Dependencies
- Imports: `android.content.Context` only.
- Used by: essentially the whole client — `XIntentTransport`, `XIntentClient`, `XIntentDispatcher`, `XIntentCatalogParser`, `XIntentJSBridge`, `SendIntentController`, `XIntentDocumentsProvider`, `LocalAudioPlayer`, `IncomingTransferManager`, `CardsActivity`, `CardsWebViewSupport`, `MainActivity`, `MainScreenSupport`, and the TTS / ProcessText activities.

## Notes
- Routing mode values follow the `doLocal*Capture` / `normal` / `doRemote*Capture` convention and are interpreted by `XIntentJSBridge` to decide whether a card's intents are handled on the phone or forwarded to the desktop.
- `getServerUrl` is used for all HTTP/WS/xblob endpoints, so a single field re-points the whole client.
- The manifest's `[intents]` list must stay in sync with what the JS bridge / activities actually implement.
