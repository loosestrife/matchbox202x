# cool-service-lighter — Session-side service host and XBLOB/XAudio host

## Overview
cool-service-lighter is the per-machine service host that matchbox202x sessions start (e.g. from `.profile`, `bun cool-service-lighter`). It opens two 1x1 X11 service windows, advertises what this machine provides (TOML service manifests, `SERVICE_MANIFEST_TOML`), and executes the intents it serves locally — launching named packages (`sys.Launch`), file pickers (`fs.PickFile*`), the local XAudio speaker sink (`xaudio.*`), and XBLOB lifecycle (create/broadcast/destructor). It also auto-launches and supervises the surrounding session daemons (xbus-daemon, cool-intent-router policy engine, cool-http-bridge, xdg-portal-bridge) and hosts the per-machine XBLOB HTTP-over-Unix-socket server. It sits between the X11 session bus and the local filesystem/processes, making local services discoverable and launchable by matchbox202x's desktop panel, Flammenwerfer, and other machines over the bus.

## Key files
- `cool-service-lighter/index.js` — entry point: creates the two service windows, publishes manifests/selections, wires the X event pump to the dispatcher, boots daemons.
- `cool-service-lighter/intent-dispatcher.js` — routes `XINTENT_INTENT_V0`/`EVENT_V0`, XAUDIO, and XBLOB ClientMessage frames to local handlers (launch, pickers, audio, blob lifecycle).
- `cool-service-lighter/intent-registry.js` — scans `matchbox.toml` package manifests, builds the intent→packages index, and generates the advertised service manifesto.
- `cool-service-lighter/xblob-host.js` — X11-facing XBLOB host: owns the blob-host window/selections, advertises the Unix-socket path, implements zenity file pickers and blob broadcast/destructor.
- `cool-service-lighter/xblob-globals.js` — shared `hostBlobs`/`softLinks` registry, blob-id parsing/allocation, and destructor; the NAT shared by the X11 and HTTP blob surfaces.
- `cool-service-lighter/xblob-server.js` — raw Node `http` server on the per-host Unix socket, dispatching to the get/put/post route handlers.
- `cool-service-lighter/routes/get.js` — GET route: serves blob metadata/bytes (JSON, fd pipe, or buffer) to clients given a `/blobs/<id>` URL.
- `cool-service-lighter/routes/put.js` — PUT route: ingests new blobs (fd-rights, file-path, stream pipes, buffers), allocates/aliases ids, and registers them.
- `cool-service-lighter/routes/post.js` — POST route: triggers blob broadcast (`/broadcast`) and delegates all other POSTs to the PUT handler.
- `cool-service-lighter/xaudio-node.js` — XAudio speaker sink: materializes audio blobs to temp files, plays them via `ffplay`, and manages playback queues, stream control, and seek.
- `cool-service-lighter/process-supervisor.js` — tracks all spawned children, forwards SIGINT/SIGTERM to them on shutdown, and provides `bun`→`node` runtime spawning.
- `cool-service-lighter/daemon-launcher.js` — auto-launches the xbus-daemon, cool-intent-router, cool-http-bridge, and xdg-portal-bridge, and fires the initial `xhtml.LoadCard` launcher card.

## Architecture / how it works
1. `index.js` boot: `xintent.init()` (shared singleton holding `routerWin`), then creates `lighterWin` (WM_NAME `MATCHBOX_SERVICE_LIGHTER`, claims `SESSION_SPEAKERS`) and `blobHostWin` (WM_NAME `XBLOB_HOST`), writes `MATCHBOX_TOML`/`SERVICE_MANIFEST_TOML`/`_NET_WM_PID`, and claims the `XBLOB_HOST_<hostname>` selection.
2. `daemon-launcher` pulls up the infrastructure: existing bus via `connectToRouter` or spawn `xbus-daemon`/`cool-intent-router`, `cool-http-bridge` on the intent-over-HTTP port, and the xdg-portal daemon; it then sends the `XBLOB_HOST_CONNECT_V0` frame (socket path + hostname) and fires the initial `xhtml.LoadCard` for the cool-xhtml-runtime launcher card.
3. Every raw `ClientMessage` on the lighter window flows through `intent-dispatcher.handleClientMessageEvent`: XINTENT frames are parsed and dispatched by intent name (`sys.Launch` spawns `packageRegistry[pkg].intents[intent].exec` detached and tracked; `fs.PickFile*` shells out to zenity; `xaudio.*` calls the audio sink; XBLOB broadcast/destructor go to the host), while the five `XAUDIO_*_V0` atoms map directly to `xaudio-node` calls.
4. XBLOB hosting: `xblob-host.init` computes the socket path and starts `xblob-server`; `xblob-globals` holds the single `hostBlobs` map that both the X11 frames and the HTTP routes read/write, so a blob created via PUT and later referenced by an X11 `XBLOB_BROADCAST_V0`/`XBLOB_DESTRUCTOR_V0` frame resolves to the same entry (NAT aliases keep a blob alive until all aliases are destroyed).
5. `process-supervisor` tracks every child (daemons, `ffplay` players, shell pickers, launched services) and group-kills them on SIGINT/SIGTERM; there is no auto-restart — `sys.Launch` is the on-demand relaunch mechanism.

Data flow examples: TTS/media service → `XAUDIO_PLAY_V0` → `xaudio-node` → `ffplay` → speakers; `fs.PickFile` → zenity → `XBlobCreate`/`XBlobTransfer` → `fs.PickFileResponse`; HTTP `PUT` → `hostBlobs` → `GET /blobs/<id>` → fd pipe or buffer.

## Run / build / test
- Run: `bun cool-service-lighter` (README onboarding step 1; normally started from the user's `.profile` on X session login).
- Prerequisites: Bun (`process-supervisor` falls back to `node`, but `routes/put.js` uses `bun:ffi` libc `pipe(2)`, so that path is Bun/Linux-specific); an X display; `zenity` for pickers; `ffplay` for audio.
- Env vars: `XBLOB_SOCKET_PATH` (default `/tmp/xblob-<hostname>-<pid>.sock`); `PORT` → `XINTENT_PORT` → `12345` (cool-http-bridge probe/launch port); `AUDIO_PLAYER_CMD`/`XAUDIO_PLAYER_CMD` (player command; default `ffplay -nodisp -autoexit`).
- No build step. The entry point is referenced by tests in the repo, but no module-level test suite is documented.

## Dependencies
- Depends on: monorepo modules `x11-promises` (xintent atoms/frames, `createClientWithPromises`, router connection) and `server-tools` (`Logger`, `alStorage`); auto-launches sibling runtimes `xbus-daemon`, `cool-intent-router`, `cool-http-bridge`, `xdg-portal-bridge`; external `@iarna/toml`, `bun:ffi`, and shell tools `zenity`, `ffplay`, `python3`/`uv`.
- Depended on by: nothing in-repo (top-level entry launched directly by `bun cool-service-lighter`); discovered at runtime by the matchbox202x desktop panel, Flammenwerfer, and cool-intent-router via its window properties and selection ownership.

## Notes
- The lighter does not serve HTTP on a TCP port itself: intent-over-HTTP lives in the separately auto-launched `cool-http-bridge` (port 12345); the lighter's own HTTP surface is the Unix socket at `XBLOB_SOCKET_PATH`, advertised as a window property.
- XAudio sink identity is the `<hostname>-speakers` convention advertised in `[XAudioSink]`; `xaudio-node` mirrors it as its default sink.
- `_NET_WM_PID` is written as a 4-byte LE CARDINAL on both windows — `cool-intent-router/xsecure.js` reads it to resolve sender identity for security policy.
- The `~` in the registry's package path is a literal string (no `os.homedir()`), so in practice the monorepo root is the operative scan root; every in-repo package (including `cool-intent-router` and the lighter itself) is registered locally.
- `routes/put.js`'s sender check (403 without `X-Sender-Win`/`Origin`) is log-only — it does not actually verify the UNIX peer credential against `_NET_WM_PID`.
- Per AGENTS.md, XBlobs can only be sent in the blob fields of messages; this host is the "natted" blob host that does the real file work (fd/file cleanup on the host, bytes over the socket).
- `seekStream` and missing `seqnum` gaps are best-effort (logged and skipped); stale `seqnum` is rejected with `XAudioPlayResponseV0 status:410 'Too Late'`.
