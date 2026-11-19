# cool-service-lighter/intent-dispatcher.js

## Purpose
The X11 ClientMessage → intent handler router for cool-service-lighter. It turns raw X events addressed to the lighter window into calls on the lighter's local capabilities (service launch, file pickers, XAudio, XBLOB lifecycle).

## Role in the architecture
Sits directly under the `rawX.on('event')` pump installed by `cool-service-lighter/index.js`. It is the ingress for every XINTENT/XAUDIO/XBLOB frame the bus delivers to this machine's service windows: it parses `XINTENT_INTENT_V0`/`XINTENT_EVENT_V0` frames, extracts the intent name, and fans out to the right local module (`sys.Launch` spawning, `fs.PickFile*` via xblob-host, `xaudio.*` via xaudio-node, blob broadcast/destructor via xblob-host). This is how intents that the lighter itself serves (rather than relaunches a service for) get executed.

## Key exports / API
- `handleClientMessageEvent(ctx)` — the single exported handler. Guards on `ev.type===33 || ev.name==='ClientMessage'` and `ev.wid===lighterWin`; runs the handler inside `alStorage.run(...)` (server-tools async-local storage) for per-request context; builds the atom dispatch map and dispatches, logging unknown atoms.
- Internal dispatch map (`buildAtomDispatchMap`), keyed by interned atom:
  - `XINTENT_INTENT_V0`, `XINTENT_EVENT_V0` → `handleIntentOrEventFrame` (parses frame, extracts intent name, looks up `INTENT_DISPATCH_TABLE`).
  - `XAUDIO_PLAY_V0` / `XAUDIO_PREFETCH_SOUND_BLOB_V0` / `XAUDIO_PLAY_STREAM_V0` / `XAUDIO_CONTROL_V0` / `XAUDIO_SEEK_STREAM_V0` → direct `xaudioNode` calls.
  - `XBLOB_BROADCAST_V0` → `parseXBlobBroadcastFrame` → `ctx.pickFiles.xblobBroadcast(frame)`.
  - `XBLOB_DESTRUCTOR_V0` → `parseXBlobDestructorFrame` → `ctx.pickFiles.xblobDestructor(frame)`.
  - `XBLOB_CREATE_RESPONSE_V0`, `XBLOB_STREAM_CLOSED_V0`, `XINTENT_DATA` → no-ops (logged/ignored here).
- `INTENT_DISPATCH_TABLE` (by intent name), with alias registration:
  - `sys.Launch` → `handleSysLaunch` (spawns `pkg.intents[intendedIntent].exec` under `pkg._path`, detached, tracked).
  - `fs.PickFilePath` → `ctx.pickFiles.pickFilePath(frame)`.
  - `fs.PickFile` → `ctx.pickFiles.pickFile(frame)`.
  - `xhtml.LoadCardResponse` → logs, and unlinks `payloadBlob` via `xintent.XBlobUnlink`.
  - XAudio aliases: `xaudio.PlaySoundBlob`/`XAudioPlaySoundBlob`/`XAudioPlaySoundBlobV0`/`XAudioPlayV0`/`XAudioPlay`/`xaudio.Play` → `xaudioNode.playSoundBlob`; `xaudio.PrefetchSoundBlob`/…`XAudioPrefetch` → `prefetchSoundBlob`; `xaudio.PlayStream`/`PlayStream`/`XAudioPlayStreamV0` → `playStream`; `xaudio.ControlStream`/…`xaudio.Control` → `controlStream`; `xaudio.SeekStream`/…`XAudioSeekV0` → `seekStream`.
- `extractIntentName(payload)` — intent/action/event from `payload` or nested `payload.data`.

## Dependencies
- Imports: `child_process` (`spawn`), `../x11-promises/xintent` (`parseXIntentIntentV0`, `XBlobUnlink`, `parseXBlobBroadcastFrame`, `parseXBlobDestructorFrame`, `widString`, `routerWin`), `../server-tools` (`Logger`, `alStorage`).
- Used by: `cool-service-lighter/index.js` (the raw-X event pump); listed in the `modules` sync manifest (line 76).

## Notes
- The context object `ctx` is assembled in `index.js` and threaded through: `{ev, X, lighterWin, atoms, packageRegistry, pickFiles, xaudioNode, trackChild}`. Handlers are thin adapters over that ctx.
- `sys.Launch` is the mechanism by which the lighter "launches and supervises" a named service on demand: it reads the target package/intent from `intent-registry` and spawns `intent.exec` (a shell string) detached, tracking the child with `process-supervisor.trackChild`.
- All frames are parsed with `{unlinkPayloadBlob: false}` so the dispatcher does not steal blob lifetime from the blob host; explicit unlink happens in `xhtml.LoadCardResponse`.
- Unknown intent names log a warn and are dropped (no error frame is sent back to the sender).
