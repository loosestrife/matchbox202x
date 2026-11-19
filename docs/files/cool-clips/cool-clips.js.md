# cool-clips/cool-clips.js

## Purpose
The cool-clips clipboard daemon. It owns the X11 `CLIPBOARD` selection for the session, ingests clipboard/file content arriving as XINTENT intents (with XBlobs), persists it to a file, and serves it to any X11 selection-requesting app via the standard selection protocol — bridging intent-based copy (from phone or another machine) to classic X11 paste.

## Role in the architecture
The "desktop clipboard & files" app of the distributed desktop. Flammenwerfer (Android) or another client sends `ui.Copy`/`fs.SendTo`/`fs.SaveAs` intents carrying an XBlob (often an fd) to the cool-clips window; the daemon claims `atoms.CLIPBOARD` ownership and answers `SelectionRequest` events from any X11 app (e.g. a text editor or `cat`-style tool) over the shared session, including across `ssh -X`. It also answers intent-level `ui.Paste`/`clipboard.*` intents directly with XBlobs, so non-X11 clients can round-trip too.

## Key exports / API
No module exports; runs `startDaemon()` on load (Bun shebang). Internally:
- Intent dispatch (`INTENT_DISPATCH_MAP`): `ui.Copy`, `fs.SendTo`, `fs.SaveAs`, `clipboard.Copy`, `clipboard.Cut` → `handleCopyOrSendToIntent`; `ui.TextProcess` → `handleTextProcessIntent`; `clipboard.Append` → `handleAppendIntent`; `ui.Paste`, `clipboard.Paste` → `handlePasteIntent`; `clipboard.ClearClipboard` → `handleClearClipboardIntent`; `clipboard.GetClipboardHistory` → `handleGetClipboardHistoryIntent`.
- Copy path: `handleCopyOrSendToIntent` reads the content blob atom via `XBlobRead(..., { receiveFd: true })`, extracts a raw buffer, persists a file, sets `currentClipboard`, pushes to `clipboardHistory`, and `X.SetSelectionOwner(daemonWin, atoms.CLIPBOARD)`.
- X11 selection serving: `handleSelectionRequest` (event type 30) → `fulfillSelectionTarget` handles `TARGETS`, `text/uri-list`, `x-special/gnome-copied-files`, binary/image, and text targets, then `sendSelectionNotify`; `handleSelectionClear` (event type 29) is a no-op that retains cached clipboard.
- Remote fetch: `fetchRemoteX11Clipboard` / `getActiveClipboardData` use `X.ConvertSelection` + `X.GetSelectionOwner` to pull the active CLIPBOARD when another app owns it.
- Event routing: X11 event type 33 (ClientMessage) with `XINTENT_INTENT_V0` → `handleIntentClientMessage`.

## Dependencies
- Imports: `path`; `../x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `XBlobCreate`, `XBlobRead`, `sendXIntentEventV0`, `atoms`, `widString`); `../x11-promises/x11-promises` (`createClientWithPromises`); `./clipboard-handlers` (all clipboard helpers).
- Used by: launched by its manifest `exec = "bun cool-clips.js"` (see `cool-clips/matchbox.toml`); a root-level duplicate daemon `cool-clips.js` reuses the same `cool-clips/clipboard-handlers` module. Listed in `modules` (line 122).

## Notes
- State is in-memory: `currentClipboard` and `clipboardHistory` (history entries only keep `{ type, name }` when reported via `clipboard.GetClipboardHistory`).
- The window is created as `ui.Copy-daemon`; the embedded `MATCHBOX_TOML_MANIFEST` is set on the window as the `MATCHBOX_TOML` property.
- `controlWord: 2` is used directly in some `sendXIntentEventV0` calls (FIN-style final) rather than the named constant.
- Selection owner is set on the daemon window, so the daemon must stay alive for the clipboard to remain available.
