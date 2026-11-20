# cool-terminal — XIntent TTY / Terminal Stream Service & 80x24 Green Phosphor Card

## Overview
The `cool-terminal` app is a terminal-as-a-card for matchbox202x: an 80x24 CRT-styled HTML card plus a Linux PTY backend service that streams a real shell over the intent bus. It sits in the "cool-*" app family — the UI half (`index.html`) is an XHtml card launched via `fs.Open`, and the UNIX half (`index.js`) is an XINTENT X11 client that owns the PTY and answers `term.GetOutStream` intents fired by the card. It is the canonical example of the README's live-migration scenario (migrating the terminal card to a phone).

## Key files
- `cool-terminal/index.html` — the 80x24 "green phosphor" card: renders a VT100-subset TTY in a CRT `<pre>` by GET-streaming the pty output XBLOB into the DOM, feeds keystrokes into the pty input XBLOB (`PUT /xblob/<id>`), and participates in live migration via `window.xhtml` (freeze/thaw, blob/channel NAT, `liveMigrate()`).
- `cool-terminal/index.js` — the backend PTY service: an XINTENT X11 client that handles `term.GetOutStream` by allocating a PTY (`posix_openpt`/`grantpt`/`unlockpt`/`ptsname` via `bun:ffi` on `libc.so.6`), wiring the caller's stdin `ReadableStream` XBLOB into the pty master, and publishing pty output as an fd-rights `ReadableStream` XBLOB (`/proc/<pid>/fd/<readfd>`) replied as `term.GetOutStreamResponse`.
- `cool-terminal/matchbox.toml` — the TPS package manifest: `[app]` identity (`cool-terminal` / "Cool Terminal"), the single 80x24 card (`index` → `index.html`), `fs.Open` (`invocation = "html"`), and `term.GetOutStream` (`exec = "bun run index.js"`).

## Architecture / how it works
1. The manifest is scanned by `cool-http-bridge/package-registry.js` and published as the `MATCHBOX_TOML` window property; this registers `term.GetOutStream` on the bus with `exec = "bun run index.js"`, so `cool-service-lighter`/`xbus-daemon` spawns `index.js` when the intent fires, and `fs.Open` lets the desktop panel / Web Card Launcher open the card.
2. The card talks to `cool-http-bridge` over HTTP: `POST /xblob` creates the `tty-stdin` `ReadableStream` blob, then `POST /intent/term/GetOutStream` with `X-Channel-Control: SYN`, `X-Tx-Id` (random 500–1499), `X-Attached-Blob-Id`, `Connection: keep-alive`; it GET-streams the returned output blob into a minimal ANSI-subset grid renderer (CSI `J`/`H`/`K` only, no colors).
3. The backend resolves the input blob's fd via `xintent.XBlobRead(..., { receiveFd: true })` and pipes it into the pty master fd; pty reads pump through a `pipe(2)` into the output blob, which the response carries as `dataBlob` with `controlWord: 2` (FIN) and payload `{ event, disposition: 'final', status: 'ok', tty }`.
4. The backend is a pure X client: `x11.createClientWithPromises()` + `xintent.connectToRouter`, then `createClientWindow('cool-terminal')` and `X.ChangeProperty` of the embedded `MATCHBOX_TOML_MANIFEST` onto its window; it dispatches `XINTENT_INTENT_V0` and `XINTENT_EVENT_V0`.
5. Live migration: the card registers its blobs/channels in `window.xhtml` (`heldBlobs`, `blobNatTable`, `openChannels`), POSTs hydration state to `/api/card-hydrated`, and uses `onfreeze`/`onthaw` + `liveMigrate(target)` (default `user-desktop:cool-xhtml-runtime`); the daemon side handles `sys.ChannelRedirect` by retargeting `session.clientWin` so the open XChannel survives the card window moving hosts.

## Run / build / test
- No build step; run it the way the README says: `bun cool-service-lighter` — `cool-service-lighter` then auto-launches the card and the `index.js` PTY service (the manifest's `exec`), and the card is opened via `fs.Open` (desktop panel / Web Card Launcher, or `fetch /apps/cool-terminal` as in the tests).
- Prerequisites: Linux (hard `libc.so.6` FFI bindings, PTY from `/dev/ptmx`), a running X11 session (the service reads the session display like any X11 endpoint), and `bun`.
- Integration tests: `tests/test_cool_terminal.js`, `tests/test_cool_terminal_live_migrate.js`, `tests/test_atd_espresso_live_migrate.js` (spawn `cool-service-lighter`, fetch `/apps/cool-terminal`, verify the card + PTY flow, including `term.GetOutStream` → `term.GetOutStreamResponse` and channel redirect after migration).

## Dependencies
- Depends on: `../x11-promises/x11-promises` + `../x11-promises/xintent` (X client, XINTENT/XBLOB V0 helpers), `../server-tools` (`Logger`), `bun:ffi` + `libc.so.6` (PTY/pipe FFI), `/matchbox202x.js` (card client runtime, `window.xhtml`/`window.xintent`), `cool-http-bridge` (HTTP intent/xblob surface), `cool-service-lighter`/`xbus-daemon` (launch + intent dispatch).
- Depended on by: `cool-service-lighter` (launches the service and card; tests exercise via it), the desktop panel / Web Card Launcher via `fs.Open`, and the `modules` sync manifest (`./cool-terminal/index.js`); README documents live-migrating this card to a phone.

## Notes
- Linux-only and port-free: no network port of its own, `O_NOCTTY` on both `posix_openpt` and explicit-tty opens.
- The output XBLOB's `data` field is an fd-rights path (`/proc/<pid>/fd/<readfd>`), not content — the receiving end must read it with `receiveFd: true` (per the repo rule, XBlobs travel only in message blob fields, NATted at the bridge and runtime).
- ANSI support is a minimal VT100 subset (clear/home/erase-to-EOL; OSC skipped, SGR silently stripped) — no colors, no arbitrary cursor addressing.
- Blob IDs are normalized to hex and mirrored into badge `dataset` attributes (`nattedBlobId`/`busBlobId`/`inNat`/`inBus`/`outNat`/`outBus`), which integration tests read via WebDriver.
- `localStorage` keys `coolTerminal.*` (`ttyName`, blob IDs, `screenText`) persist grid/blob state for re-hydration after migration.
