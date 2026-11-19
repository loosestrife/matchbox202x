# final-copy-pro.js

## Purpose
A Node/Bun CLI that puts files or text on the XINTENT bus, the command-line analogue of the spec's `cat --xintent ui.Copy` example. It builds an XBLOB payload (text, stdin stream, or a file descriptor-rights file) and dispatches an `XINTENT_INTENT_V0` frame (default `ui.Copy`, or `fs.SendTo`/any other intent) to the XINTENT router.

## Role in the architecture
This is the producer side of the clipboard/file-send pipeline: it is the "source" that `cool-clips.js` (the CLIPBOARD-selection-owning daemon) and other registered apps (Flammenwerfer, DLNA bridge) receive via XINTENT. It talks X11 directly through `x11-promises/xintent.js` (connect to router, create a client window, `XBlobCreate`, `sendXIntentIntentV0`), so it works headless-on-X like any other XINTENT participant. It also performs destination discovery the same way the desktop does: read the router window's `AGGREGATE_TOML` property, else `GET /api/tags` from the cool-http-bridge.

## Key exports / API
CLI script (no module exports). Usage from the file header:
- `final-copy-pro.js cat.png` — copy file via `ui.Copy`, no dialog
- `--intent fs.SendTo cat.png` — send via `fs.SendTo` (opens Zenity target dialog)
- `--intent fs.SendTo --app cool-clips cat.png` — send directly to a named app
- `--select-app cat.png` — copy via `ui.Copy` with Zenity target dialog
- `--intent ui.Copy --echo "<b>html</b>"` — copy text to clipboard

Flags: `--type/-t` (mime override), `--intent/-i`, `--target/-a`/`--app` (target app id), `--echo/-e`, `--file/-f`, `--select-app/-s`, plus one positional (file path or literal text).

Internal functions: `parseCliArgs`, `selectInputMode` (echo / stdin / file / positionalText), `buildTextBlobPayload`, `buildStdinBlobPayload`, `buildFileBlobPayload`, `discoverSendToTargets`, `selectTargetWithZenity`, `fetchApiTags`, `fetchAggregateTomlFromRouter`.

## Dependencies
- Imports: Node builtins `fs`, `http`, `path`, `child_process` (`spawnSync`); `@iarna/toml`; `./x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `sendXIntentIntentV0`, `XBlobCreate`); `./x11-promises/x11-promises` (`createClientWithPromises`).
- Used by: `desktop-integrations/final-copy-pro.nemo_action` (`Exec=final-copy-pro --intent fs.SendTo %F`); tests `tests/test-e2e-pipeline.js`, `tests/test_final_copy_send_to.js`, `tests/test_transcode_real_final_copy_pro.js`, `tests/test_zero_copy_append_paste.js`, `tests/test_fd_rights_python.py` (runs it via `bun`); `tests/test_transcode_pipeline.py` constructs the exact payload it emits; listed in the `modules` file.

## Notes
- Env vars: `XINTENT_PORT` or `PORT` (default `12345`) for the `http://localhost:<port>/api/tags` discovery fallback (served by cool-http-bridge, `index.js` route `/api/tags`); 1500 ms HTTP timeout, falls back to `null` gracefully.
- Discovery reads the router window's `AGGREGATE_TOML` property first (parsed with `@iarna/toml`), then HTTP; candidates are app ids registered for `fs.SendTo`, `fs.SaveAs`, or `media.Play`.
- File payloads are XBLOBs with `_dataType: 'fd-rights'`, `contentEncoding: 'fd-rights'`, `url: file://<path>`, `data: <absolute path>` — the blob is a file-descriptor right, not inline bytes (see XBLOB natting rule in AGENTS.md).
- Default intent is `ui.Copy`; a Zenity `--list` dialog is spawned when no `--app` is given for `fs.SendTo` or when `--select-app` is set; cancelling the dialog exits 0.
- `FRIENDLY_APP_NAMES` maps `cool-clips` and `user-phone:flammenwerfer` to display names; `dlna-*` app ids get `DLNA (...)` display names.
- MIME type is guessed from an extension table (`.png`, `.mp4`, `.mp3`, `.json`, …) with `application/octet-stream` fallback.
