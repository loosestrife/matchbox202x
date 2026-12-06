# cool-service-lighter/index.js

## Purpose
Entry point of cool-service-lighter (run as `bun cool-service-lighter` per the README). It opens the lighter's X11 service window, registers the service manifests and X11 atoms/selections, wires the raw X event pump to the intent dispatcher, and boots the surrounding daemons (including the standalone blob host).

## Role in the architecture
This is the session-side service host: it advertises "what this machine provides" on the X session bus so the desktop panel (matchbox202x) and Flammenwerfer can find and launch local services. It creates the single service window (WM_NAME `MATCHBOX_SERVICE_LIGHTER`), claims the `SESSION_SPEAKERS` selection, publishes its `matchbox.toml`-style manifest plus a `SERVICE_MANIFEST_TOML` (from `intent-registry`), and then hands every raw `ClientMessage` to `intent-dispatcher.handleClientMessageEvent`. It also drives `daemon-launcher` to bring up the bus master, intent policy router, HTTP bridge, portal bridge, and per-host blob host, then fires the initial `xhtml.LoadCard` for the runtime launcher card. It no longer creates a dedicated `XBLOB_HOST` window — blob hosting is the standalone `cool-blob-host` daemon, which this entry auto-launches and supervises.

## Key exports / API
- Exports: `parseCliArgs`, `startLighter`. The module is also the script entry: `startLighter()` runs at load only when `require.main === module`.
- `parseCliArgs(argv = process.argv.slice(2), env = process.env)` — parses `--replace`, `--intent-router <pkg>` / `--intent-router=<pkg>`, `--blob-host <pkg>` / `--blob-host=<pkg>`, `--xchannel-busmaster <pkg>` / `--busmaster <pkg>` (and the `=` forms); defaults come from env `INTENT_ROUTER` / `BLOB_HOST` / `XCHANNEL_BUSMASTER`. Returns `{ replace, intentRouter, blobHost, busmaster }`.
- `ATOM_MAP_SPEC` / `internLighterAtoms(X)` — interns the atom set used by the dispatcher: `XINTENT_INTENT_V0`, `XINTENT_EVENT_V0`, `XAUDIO_PLAY_V0`, `XAUDIO_PREFETCH_SOUND_BLOB_V0`, `XAUDIO_PLAY_STREAM_V0`, `XAUDIO_CONTROL_V0`, `XAUDIO_SEEK_STREAM_V0`, `XBLOB_BROADCAST_V0`, `XBLOB_STREAM_CLOSED_V0`, `XBLOB_DESTRUCTOR_V0`, `XBLOB_CREATE_RESPONSE_V0`, `XINTENT_DATA`.
- Embedded `matchboxToml` — `[app] id = "cool-service-lighter"`, `[intents]` `sys.Launch`/`fs.PickFile`/`fs.PickFilePath` = true, `[XAudioSink] name = "<hostname>-speakers"`; written to the lighter window under `MATCHBOX_TOML`.
- `startLighter(options = cliOptions)`:
  - Logs `registry.xintentServicesManifesto`, then `supervisor.setupSignalHandlers()`.
  - `x11.createClientWithPromises()` → `lighterWin` (1x1, `PropertyChange` mask; no second blob-host window).
  - `pickFiles.init({X, lighterWin, trackChild})` (file-picker) and `xaudioNode.init({X, lighterWin, sinkName, trackChild})`.
  - Sets `WM_NAME`, `MATCHBOX_TOML`, `SERVICE_MANIFEST_TOML`, `_NET_WM_PID` on `lighterWin`; claims `SESSION_SPEAKERS` via `xintent.claimManagerSelection(..., { replace: options.replace ?? hasReplaceFlag })` — an existing owner is left intact unless replace.
  - `rawX.on('event', ...)` → `dispatcher.handleClientMessageEvent`.
  - `Promise.all([launcher.ensureXIntentRouter(X, root, {busmaster, intentRouter, replace}), launcher.ensureHttpBridge(), launcher.ensureXdgPortalBridge()])`, then `await launcher.ensureXBlobHost(X, root, {blobHost, replace})`.
  - On `routerWin`: `launcher.launchInitialXhtmlCard` (no `sendHostConnectFrame` anymore).

## Dependencies
- Imports: `os` (imported; hostname now comes from `xintent.getLocalHostname()`), `@iarna/toml` (`TOML.stringify`), `../x11-promises/x11-promises` (`createClientWithPromises`), `../x11-promises/xintent` (`init`, `getLocalHostname`, `claimManagerSelection`, plus runtime atoms), `../server-tools` (`Logger`), `./file-picker` (`pickFiles`), `./xaudio-node` (`xaudioNode`), `./process-supervisor` (`supervisor`), `./daemon-launcher` (`launcher`), `./intent-dispatcher` (`dispatcher`), `./intent-registry` (`registry`).
- Used by: `cool-service-lighter/test/provides.test.js` (`parseCliArgs`). Top-level entry; launched directly by `bun cool-service-lighter`. Listed in the `modules` sync manifest (docs/README.md, cool-service-lighter section, line 73).

## Notes
- `xintent.init({logger})` is called here once at module load — the x11-promises/xintent module is a shared singleton that later holds `routerWin`; all other modules read `xintent.routerWin`.
- Sink name convention: `<hostname>-speakers` (e.g. `user-desktop-speakers`) is the XAudio sink identity advertised in `[XAudioSink]` and used as the default `xaudio-node` sink; `xaudio-node.js` mirrors it as `${os.hostname()}-speakers`.
- `_NET_WM_PID` is written as a 4-byte LE CARDINAL on the lighter window — this is what `cool-intent-router/xsecure.js` reads to resolve sender identity for security policy.
- The lighter does not itself serve HTTP and holds no blob state: the blob data plane is the standalone `cool-blob-host` daemon (auto-launched via `ensureXBlobHost`), and intent-over-HTTP is the separately auto-launched `cool-http-bridge`.
- `setupSignalHandlers()` and the manifesto log moved into `startLighter()`, so `require('./index')` from a test no longer installs global signal handlers or boots anything.
