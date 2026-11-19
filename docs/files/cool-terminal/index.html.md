# cool-terminal/index.html

## Purpose
The 80x24 "green phosphor" terminal card for `cool-terminal`: a self-contained HTML page that renders a VT100-subset TTY in a CRT-styled `<pre>` by streaming the pty output XBLOB into the DOM, and feeds keystrokes into the pty input XBLOB.

## Role in the architecture
It is the UI half of the `cool-terminal` app (the backend `cool-terminal/index.js` owns the PTY). The card talks to `cool-http-bridge` over HTTP: it creates a `ReadableStream` input blob (`POST /xblob`), fires `term.GetOutStream` (`POST /intent/term/GetOutStream` with `X-Channel-Control: SYN`, `X-Tx-Id`, `X-Attached-Blob-Id`), then GET-streams the returned output blob. It participates in live migration through the `window.xhtml` runtime client: freeze/thaw state handlers, blob/channel NAT registration, and `window.xhtml.liveMigrate()` — matching the README scenario of migrating the terminal card to a phone.

## Key exports / API
- UI elements: `#geom-badge` (80x24), `#tty-badge`, `#in-blob-badge`/`#out-blob-badge`/`#blob-badge` (nat/bus blob IDs, also in `dataset` attrs `nattedBlobId`/`busBlobId`/`inNat`/`inBus`/`outNat`/`outBus`), `.crt-viewport` `#crt-viewport` (focusable, scanline overlay), `#terminal-screen` (`<pre data-cols="80" data-rows="24">`), `#cmd-input` + SEND, CLEAR, NEW TTY (`#reconnect-btn`), MIGRATE (`#migrate-btn`) buttons.
- JS entry points (inline `<script>`): `startTerminalSession()` (POST `/xblob` → `tty-stdin` ReadableStream blob; POST `/intent/term/GetOutStream` with headers `X-Channel-Control: SYN`, `X-Tx-Id` (random 500–1499), `X-Attached-Blob-Id`, `Connection: keep-alive`, `Prefer: return=minimal`; parses multipart via `extractOutStreamFromMultipart` looking for `X-Attached-Blob-Id` header and a `term.getOutStreamResponse` JSON event), `sendKeystrokes(str)` (`PUT /xblob/<inBlobId>`), `pipeOutStreamToScreen(targetOutBlobId, signal)` (GET `/xblob/<id>` `application/octet-stream` reader loop), `stripAndApplyAnsi`, `putChar`, `renderGrid`, `resetScreenGrid`, `registerTerminalBlobsAndChannels`, `syncTerminalStateToBridge`, `updateBadges`, `toHexBlobId`.
- Intents/protocol: `term.GetOutStream` (SYN channel, keep-alive); output blob ID arrives attached to the response (per repo rule, XBlobs travel in blob fields).
- Bridge/runtime integration: `window.xhtml.ensureCardSession({cardApp:'cool-terminal', cardId:'index'})`; registers blobs in `window.xhtml.heldBlobs` + `blobNatTable`, awaits `window.xhtml.whenRemapped('blob', ...)`; sets `window.xhtml.openChannels.set(termTxId, {txId, intent:'term.GetOutStream', app:'cool-terminal'})`; POSTs hydration state to `/api/card-hydrated` with `X-Card-Window` header (localStorage snapshot, `heldBlobs`, `openChannels`, `blobNatTable`, `channelNatTable`, `customState {grid, cursorRow, cursorCol, ttyName, inBlobId, outBlobId, termTxId}`); `window.xhtml.onfreeze`/`window.xhtml.onthaw` for migration; listens for `xhtml:blob-transferred` window event.
- MIGRATE button: `window.xhtml.liveMigrate(target)` where target = `host:cool-xhtml-runtime` (reads `#xhtml-migrate-host-input`/`#xhtml-migrate-host-select` if present, else `user-desktop`).
- `DOMContentLoaded`: if URL has `?hydrateBlob`/`?migrateBlob`/`?migrate` → hydration mode (skip session start; `onthaw` restores); else `resetScreenGrid()` + `startTerminalSession()`.

## Dependencies
- Imports: `/matchbox202x.js` (client library, `window.xhtml`/`window.xintent`), loaded in `<head>`.
- Used by: `cool-terminal/matchbox.toml` (`fs.Open` → card `index`); `cool-service-lighter` auto-launches it (see `tests/test_cool_terminal.js`, `tests/test_cool_terminal_live_migrate.js`, `tests/test_atd_espresso_live_migrate.js` which fetch `/apps/cool-terminal` and verify the card + PTY flow); `README.md` documents live-migrating this card to a phone.

## Notes
- ANSI support is a minimal subset: CSI `J` (2/3 = full clear), `H`/`1;1H` (home), `K` (clear to end of line); OSC `]` sequences are skipped; SGR/other CSI are silently stripped — no colors, no arbitrary cursor addressing.
- Blob IDs are normalized to hex (`toHexBlobId` → `0x...`) and mirrored into badge `dataset` attributes, which integration tests read via WebDriver.
- Keystrokes: viewport `keydown` sends printable chars, Enter → `\n`, Backspace → `\x7f`, Tab; `cmd-input` Enter submits the whole line.
- `localStorage` keys `coolTerminal.*` (`ttyName`, `inBlobId`, `outBlobId`, `localInBlobId`, `localOutBlobId`, `screenText`) persist for re-hydration after migration.
- stdin writes go to the bridge's XBLOB `ReadableStream` endpoint; the daemon side (`cool-terminal/index.js`) pipes them into the pty master fd.
