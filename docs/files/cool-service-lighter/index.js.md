# cool-service-lighter/index.js

## Purpose
Entry point of cool-service-lighter (run as `bun cool-service-lighter` per the README). It opens the lighter's two X11 service windows, registers the service manifests and X11 atoms/selections, wires the raw X event pump to the intent dispatcher, and boots the surrounding daemons.

## Role in the architecture
This is the session-side service host: it advertises "what this machine provides" on the X session bus so the desktop panel (matchbox202x) and Flammenwerfer can find and launch local services. It creates the main service window (WM_NAME `MATCHBOX_SERVICE_LIGHTER`, claims the `SESSION_SPEAKERS` selection) and a dedicated XBlob host window (WM_NAME `XBLOB_HOST`), publishes its `matchbox.toml`-style manifest plus a `SERVICE_MANIFEST_TOML` (from `intent-registry`), and then hands every raw `ClientMessage` to `intent-dispatcher.handleClientMessageEvent`. It also triggers `daemon-launcher` to bring up the bus, HTTP bridge, and portal bridge, sends the blob-host connect frame, and fires the initial `xhtml.LoadCard` for the runtime launcher card.

## Key exports / API
- Script entry (no meaningful module exports; `module.exports` absent). Key internals:
- `ATOM_MAP_SPEC` / `internLighterAtoms(X)` — interns the atom set used by the dispatcher: `XINTENT_INTENT_V0`, `XINTENT_EVENT_V0`, `XAUDIO_PLAY_V0`, `XAUDIO_PREFETCH_SOUND_BLOB_V0`, `XAUDIO_PLAY_STREAM_V0`, `XAUDIO_CONTROL_V0`, `XAUDIO_SEEK_STREAM_V0`, `XBLOB_BROADCAST_V0`, `XBLOB_STREAM_CLOSED_V0`, `XBLOB_DESTRUCTOR_V0`, `XBLOB_CREATE_RESPONSE_V0`, `XINTENT_DATA`.
- Embedded `matchboxToml` — `[app] id = "cool-service-lighter"`, `[intents]` `sys.Launch`/`fs.PickFile`/`fs.PickFilePath` = true, `[XAudioSink] name = "<hostname>-speakers"`; written to the lighter window under `MATCHBOX_TOML`.
- `blobhostMatchboxToml` — `[XBlobHost] host = "<hostname>"` on the blob-host window.
- `startLighter()`:
  - `x11.createClientWithPromises()` → `lighterWin` + `blobHostWin` (both 1x1, `PropertyChange` mask).
  - `pickFiles.init` (xblob-host) and `xaudioNode.init` with `{X, lighterWin, sinkName, trackChild}`.
  - Sets `WM_NAME`, `MATCHBOX_TOML`, `SERVICE_MANIFEST_TOML`, `_NET_WM_PID` (both windows), claims `SESSION_SPEAKERS` selection.
  - `rawX.on('event', ...)` → `dispatcher.handleClientMessageEvent`.
  - `Promise.all([launcher.ensureXIntentRouter, launcher.ensureHttpBridge, launcher.ensureXdgPortalBridge])`; on `routerWin`: `pickFiles.sendHostConnectFrame(routerWin)` + `launcher.launchInitialXhtmlCard`.

## Dependencies
- Imports: `os`, `@iarna/toml` (`TOML.stringify`), `../x11-promises/x11-promises` (`createClientWithPromises`), `../x11-promises/xintent` (`init`, plus runtime atoms), `../server-tools` (`Logger`), `./xblob-host` (`pickFiles`), `./xaudio-node` (`xaudioNode`), `./process-supervisor` (`supervisor`), `./daemon-launcher` (`launcher`), `./intent-dispatcher` (`dispatcher`), `./intent-registry` (`registry`).
- Used by: nothing (top-level entry; launched directly by `bun cool-service-lighter` and referenced by tests). Listed in the `modules` sync manifest (line 73).

## Notes
- `xintent.init({logger})` is called here once at module load — the x11-promises/xintent module is a shared singleton that later holds `routerWin`; all other modules read `xintent.routerWin`.
- Sink name convention: `<hostname>-speakers` (e.g. `user-desktop-speakers`) is the XAudio sink identity advertised in `[XAudioSink]` and used as the default `xaudio-node` sink; `xaudio-node.js` mirrors it as `${os.hostname()}-speakers`.
- `_NET_WM_PID` is written as a 4-byte LE CARDINAL on both windows — this is what `cool-intent-router/xsecure.js` reads to resolve sender identity for security policy.
- The lighter does not itself serve HTTP; it delegates blob HTTP to `xblob-host`/`xblob-server` (Unix socket) and intent-over-HTTP to the separately auto-launched `cool-http-bridge`.
