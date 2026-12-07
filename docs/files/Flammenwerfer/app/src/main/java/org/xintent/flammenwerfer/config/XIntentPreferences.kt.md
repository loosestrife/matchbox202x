# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/config/XIntentPreferences.kt

## Purpose
SharedPreferences-backed configuration store for the Flammenwerfer client: the list of bridges (buses) the client connects to simultaneously, identity, routing policies, and per-action target apps.

## Role in the architecture
The single source of truth every other layer reads: `XIntentTransport` (bridge list, advertised name, manifest, UDP port), the dispatcher (target apps, default remote device), the JS bridge (routing modes), the catalog parser (server URL), and the audio player. It now holds the multi-bus bridge configuration (e.g. `user-desktop` AND `user-laptop`) that lets Flammenwerfer run one concurrent connection per bridge and NAT blob IDs between them so card blob fields can reference blobs hosted on a far bus. It also generates the TOML capability `manifest` that the app advertises via `bridge.Advertise` so the X session knows which intents the Android enclave handles.

## Key exports / API
- `data class BridgeConfig(id, name, url, active = true)` with `normalizedUrl` (trimmed, trailing `/` stripped): one entry in the multi-bus bridge list.
- `object XIntentPreferences`:
  - Defaults: `DEFAULT_SERVER_URL = "http://10.0.2.2:12345"` (emulator host loopback), `DEFAULT_HOSTNAME = "user-phone"`, `DEFAULT_UDP_PORT = 12346`, `DEFAULT_REMOTE_DEVICE = "user-desktop"`.
  - Bridge list (multi-bus): `getBridges` / `setBridges` (persisted as a JSON array under `bridges_json` via `serializeBridges` / `parseBridgesJson`), `getActiveBridges` (active + non-blank URL), `getPrimaryBridge` (first active bridge, falling back to the first with a URL, then a default `user-desktop` config). `getBridges` migrates legacy single-bridge prefs (`server_url` + `default_remote_device`) into a one-entry list when `bridges_json` is not yet set; `setBridges` keeps those legacy keys in sync with the primary bridge.
  - `get/setServerUrl` is now sugar over the bridge list: `getServerUrl` returns the primary bridge's URL, and `setServerUrl` rewrites the first active bridge in place (adding a single entry if the list is empty). `get/setHostname`, `get/setUdpPort`, `get/setDefaultRemoteDevice` (blank input falls back to the default).
  - Remote routing helpers: `REMOTE_MODE_PREFIX = "remote:"`, `remoteModeFor(connectionName)` → `"remote:<name>"`, `extractRemoteTarget(mode)` → the target after the `remote:` prefix (or null), `isRemoteRoutingMode(mode)` (starts with `remote:` or contains "Remote").
  - `getAdvertisedName()` → `<hostname>:flammenwerfer`.
  - `getManifest()`: TOML string declaring `[computer]`, `[app]`, `[intents]` (`ui.Copy`, `ui.Paste`, `ui.TextToSpeech`, `fs.PickFile`, `fs.SendTo`, `xhtml.LoadCard`, `xhtml.LiveMigrate`, `sys.LiveMigrate`), and `[XAudioSink]`.
  - Routing modes (string, with legacy-bool fallback): `get/setAudioRoutingMode` (legacy `use_local_audio`, local mode `doLocalAudioCapture`, default local), `get/setTtsRoutingMode` (default normal), `get/setClipboardRoutingMode`, `get/setFsRoutingMode`.
  - `isLocalAudioEnabled` / `isLocalTtsEnabled` convenience predicates.
  - `get/setTargetApp(context, actionIndex)` (per-index `target_app_action_<index>` keys; defaults: action 2 → `cool-bible`, others → `cool-clips`), `get/setTtsTargetApp` (default `cool-tts`).
- Prefs file name: `xintent_prefs`.

## Dependencies
- Imports: `android.content.Context`, `org.json.JSONArray`, `org.json.JSONObject` (bridge-list JSON (de)serialization).
- Used by: essentially the whole client — `XIntentTransport`, `XIntentClient`, `XIntentDispatcher`, `XIntentCatalogParser`, `XIntentJSBridge`, `SendIntentController`, `XIntentDocumentsProvider`, `LocalAudioPlayer`, `IncomingTransferManager`, `CardsActivity`, `CardsWebViewSupport`, `MainActivity`, `MainScreenSupport`, the TTS / ProcessText activities, plus the new multi-bus pieces: `BridgeRegistry` (resolves which bridge an outbound intent goes to), `XBlobNatManager` (blob ID NAT table across bridges), and `XIntentBlobClient` (blob endpoints per bridge URL).

## Notes
- Routing mode values follow the `doLocal*Capture` / `normal` / `doRemote*Capture` convention and are interpreted by `XIntentJSBridge` to decide whether a card's intents are handled on the phone or forwarded to the desktop. A `remote:<connectionName>` mode (see `remoteModeFor` / `extractRemoteTarget`) targets a specific named bridge connection rather than the primary one.
- `getServerUrl` (primary bridge URL) is used for all HTTP/WS/xblob endpoints, while `getBridges` / `getActiveBridges` drive the concurrent bridge connections; a card's blob field can reference a blob hosted on a far bridge, resolved by the bridge-side NAT.
- The manifest's `[intents]` list must stay in sync with what the JS bridge / activities actually implement.
