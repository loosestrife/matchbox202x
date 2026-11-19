# cool-clips.js

## Purpose
The "copy-daemon": a headless X11 clipboard daemon that owns the X `CLIPBOARD` selection and serves both XINTENT copy/paste intents and classic X11 `SelectionRequest` traffic, so the matchbox202x session has a persistent, history-backed clipboard for text and files.

## Role in the architecture
It is the X11/XBLOB bridge between the XINTENT world and ordinary X clipboard consumers. Inbound, it receives `XINTENT_INTENT_V0` ClientMessages on its daemon window, reads the referenced XBLOB (with fd rights, `receiveFd: true`), persists it to disk via `persistClipboardFile`, and claims `atoms.CLIPBOARD` selection ownership. Outbound, it answers X11 selection requests with the appropriate target representations. It registers itself with the xbus-daemon by setting a `MATCHBOX_TOML` manifest property on its window, which is how the router knows `cool-clips` handles `fs.SendTo`, `fs.SaveAs`, `ui.Copy`, `ui.Paste`, `ui.TextProcess`. A near-identical path-adjusted sibling, `cool-clips/cool-clips.js`, is what `cool-clips/matchbox.toml` execs (`bun cool-clips.js` with the package dir as cwd, launched by cool-service-lighter).

## Key exports / API
CLI/daemon script (no module exports).

Intents handled (`INTENT_DISPATCH_MAP`):
- `ui.Copy`, `fs.SendTo`, `fs.SaveAs`, `clipboard.Copy`, `clipboard.Cut` → `handleCopyOrSendToIntent` (XBlobRead → persist file → set CLIPBOARD owner, push to `clipboardHistory`)
- `ui.TextProcess` → `handleTextProcessIntent` (text from `payload.text`)
- `clipboard.Append` → `handleAppendIntent` (append to current text clipboard)
- `ui.Paste`, `clipboard.Paste` → `handlePasteIntent` (recreates an XBLOB of active clipboard and replies on the same channel)
- `clipboard.ClearClipboard` → clears cache and history
- `clipboard.GetClipboardHistory` → replies with `clipboard.GetClipboardHistoryResponse` event

Selection targets served in `fulfillSelectionTarget`: `TARGETS`, `text/uri-list`, `x-special/gnome-copied-files` (gnome file-copy format), binary/image targets (`image/*`, `application/octet-stream`), text atoms (`UTF8_STRING`, `STRING`, `TEXT`, `text/plain`, `text/plain;charset=utf-8`, `text/html`).

Emitted XINTENT events: `ui.PasteResponse` (disposition `final`), `clipboard.GetClipboardHistoryResponse`.

## Dependencies
- Imports: `path`; `./x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `XBlobCreate`, `XBlobRead`, `sendXIntentEventV0`, `atoms`, `widString`); `./x11-promises/x11-promises`; `./cool-clips/clipboard-handlers` (`changePropertyChunked`, `buildSelectionNotifyBuffer`, `sendSelectionNotify`, `extractRawBufferFromContent`, `persistClipboardFile`, `buildSupportedTargetsList`, `resolveBinarySelectionBuffer`, `resolveTextSelectionBuffer`).
- Used by: `cool-clips/matchbox.toml` (exec `bun cool-clips.js` for the five intents above); tests `tests/test-e2e-pipeline.js`, `tests/test_final_copy_send_to.js`, `tests/test_zero_copy_append_paste.js` (spawn the root copy); listed in the `modules` file.

## Notes
- X event dispatch is by raw event type codes: `ev.type === 33` (ClientMessage) + `message_type === atoms.XINTENT_INTENT_V0` for intents; `ev.type === 30` (SelectionRequest) and `ev.type === 29` (SelectionClear) on `atoms.CLIPBOARD`.
- `fetchRemoteX11Clipboard` re-uses the interned `MATCHBOX_TOML` atom as the SelectionNotify reply property on its own window (ConvertSelection/SelectionNotify with a 1000 ms timeout) and deletes the property after reading — do not rely on `MATCHBOX_TOML` on that window as a manifest while a fetch is in flight.
- `handleSelectionClear` intentionally retains the cached `currentClipboard` as a fallback after X11 says the selection was lost.
- `getActiveClipboardData` returns the cache when cool-clips is the CLIPBOARD owner, otherwise tries to pull `UTF8_STRING` from the remote selection owner, falling back to cache/empty text.
- Interns an explicit `ATOM_LIST` (17 atoms) at startup and builds a reverse `atomNames` map for target-name resolution.
- Console output is prefixed `[copy-daemon]`; emoji log lines (`📋 CLIPBOARD CLAIMED`) are part of normal operation.
