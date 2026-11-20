# cool-clips — Desktop clipboard & files daemon (XINTENT-to-X11 bridge)

## Overview
cool-clips is the matchbox202x "desktop clipboard & files" app: an X11 daemon that owns the session `CLIPBOARD` selection and bridges intent-based copy (from Flammenwerfer/Android or another machine, delivered as XINTENT intents carrying XBlobs) to classic X11 paste, so any X11 app in the session — local or over `ssh -X` — can paste it. It sits alongside the root-level `cool-clips.js` daemon (documented under the root module), which reuses this directory's `clipboard-handlers` module.

## Key files
- `cool-clips/cool-clips.js` — the clipboard daemon: claims X11 `CLIPBOARD`, ingests copy/file/paste intents, persists clips, and serves X11 selection requests (Bun script, `startDaemon()` on load).
- `cool-clips/clipboard-handlers.js` — helper library for the daemon: ImageMagick image conversion, chunked property writes, SelectionNotify construction, and XIntent/XBlob payload normalization into buffers/paths/targets.
- `cool-clips/matchbox.toml` — TPS manifest declaring app id `cool-clips` and the file/clipboard intents it serves, each mapped to `exec = "bun cool-clips.js"`.

## Architecture / how it works
Flammenwerfer or another client sends `ui.Copy`/`fs.SendTo`/`fs.SaveAs` intents carrying an XBlob (often an fd) to the daemon window; X11 event type 33 (ClientMessage) with `XINTENT_INTENT_V0` routes into `handleIntentClientMessage`, which dispatches via `INTENT_DISPATCH_MAP`. The copy path reads the blob via `XBlobRead(..., { receiveFd: true })`, normalizes it to a raw buffer (fd-rights read through `/proc/self/fd/N`, base64/data-URL, or UTF-8), persists it to `/tmp/xintent_clipboard/`, sets `currentClipboard`, pushes to `clipboardHistory`, and calls `X.SetSelectionOwner(daemonWin, atoms.CLIPBOARD)`. It then answers standard `SelectionRequest` (event 30) from any X11 app via `fulfillSelectionTarget` (handles `TARGETS`, `text/uri-list`, `x-special/gnome-copied-files`, binary/image, and text targets) followed by `sendSelectionNotify`; `SelectionClear` (event 29) is a no-op that retains the cached clipboard. It also answers intent-level `ui.Paste`/`clipboard.*` intents directly with XBlobs so non-X11 clients round-trip, and can pull the active `CLIPBOARD` from another owner via `X.ConvertSelection`/`X.GetSelectionOwner`. ImageMagick `convert` implements the cross-MIME paste story (e.g. `image/jpeg` from a webp source).

## Run / build / test
- Launch: `bun cool-clips.js` from the `cool-clips/` directory (the manifest `exec` paths are relative, so the launcher must run with that cwd, or an equivalent).
- Prerequisites: Bun, a reachable XINTENT router (via `connectToRouter` from `x11-promises`), and ImageMagick `convert` on `PATH` for cross-format image paste. No HTTP port — it is an X11 client daemon, not a web service.
- No standalone test file under this module; the root-level `tests/` suite and the root `cool-clips.js` daemon cover related paths.

## Dependencies
- Depends on: `x11-promises` (`x11-promises/xintent` and `x11-promises/x11-promises`), Node `fs`/`path`/`child_process`, external ImageMagick `convert`; launched by the TPS manifest (`matchbox.toml`).
- Depended on by: the service launcher / XINTENT router that spawns it per `exec`; Flammenwerfer, whose catalog/dispatcher default action targets to `cool-clips` (`fs.SendTo` is the primary Android "send to this app" path); the root-level `cool-clips.js` daemon, which imports `cool-clips/clipboard-handlers`; listed in `modules` (line 122).

## Notes
- State is in-memory: `currentClipboard` and `clipboardHistory` (history reports only `{ type, name }`).
- The daemon window is named `ui.Copy-daemon`; the embedded `MATCHBOX_TOML_MANIFEST` is set on the window as the `MATCHBOX_TOML` property (advertises `clipboard.*` intents as plain booleans, no `exec`), distinct from `matchbox.toml` — the window property is what peers discover at runtime.
- Clipboard files persist under `/tmp/xintent_clipboard/`, a shared, world-visible temp location; file names come from payload content.
- Selection owner lives on the daemon window, so the daemon must stay alive for the clipboard to remain available.
- Some `sendXIntentEventV0` calls use literal `controlWord: 2` (FIN-style final) rather than the named constant.
