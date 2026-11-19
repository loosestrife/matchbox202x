# tests/test_xhtml_live_migrate.js

## Purpose

End-to-end test for the `xhtml.LiveMigrate` intent: migrating a live web card from one X11 card window to another with **zero data loss** — XBlobs hard-linked/soft-linked to the old window are atomically re-granted to the new window, and an open streaming XChannel is corked, redirected, and reattached (including replay of frames emitted while corked).

It proves the whole phone→laptop story in one process tree: a mock streaming service on the real X11 bus, a "phone" card proxy window, a live `media.StreamJob` channel, corking, the migrate call, old-window destruction, WebSocket reattach on the new window, and a real headless Firefox (cool-xhtml-runtime in Xvfb) hydrating localStorage/DOM/blob references from the snapshot blob.

## Role in the architecture

This is the flagship E2E for the XHtml runtime path described in `polyfills.md` (XBlobs natted at bridges; XBLOB_BROADCAST_V0 for soft-linked observers). It couples four moving parts:

1. **cool-service-lighter** (X11 router + `cool-http-bridge` on `PORT`/`XINTENT_PORT`, default 12355): card session allocation (`/api/card-session`), XBLOB HTTP API (`/xblob/XBlobCreate`, `/xblob/XBlobSoftLink`, `/blobs/<id>`), intent dispatch (`/intent/...`), long-lived multipart XChannel streaming (`X-Tx-Id`, `X-Channel-Control: SYN`, `multipart/mixed` with `--MatchboxFrameBoundary` frames), and WebSocket reattach (`/ws?cardWin=...&reattachTxIds=...`).
2. **mock-stream-service** (in-process X11 client via `x11-promises`): advertises a `matchbox.toml` with `media.StreamJob` and replies on the channel with `ui.Progress` frames and `XBLOB_BROADCAST_V0` updates, deliberately sending frames *while the card window is corked*.
3. **cool-xhtml-runtime** (headless Firefox under Xvfb): loads the migrated card page with `hydrateBlob=<stateBlob>`, then reports `hydratedReport` (User-Agent, localStorage, DOM inputs, `heldBlobs`, `softLinkedBlobs`) visible via `GET /api/debug/xaudio`.
4. **Web Card Launcher**: the runtime's own card, auto-popped by cool-service-lighter, which discovers other cards on the bus (`cool-amp`, `cool-terminal`, `intent-test-card`) and is exercised with `xhtml.LoadCard`.

It is step 9 of `tests/run_all_tests.sh` (run under `xvfb-run -a`, `PORT=12355`/`XINTENT_PORT=12355`).

## Key exports / API

No exports — standalone script. Notable internals:

- `parseMultipartFrames(chunkStr)` — splits a `multipart/mixed` chunk on the `--MatchboxFrameBoundary` line and JSON-parses each frame body (falls back to a single JSON parse).
- `pollHttpReady()` — polls `GET /matchbox202x.js` until 200.
- `httpRequest(method, urlPath, headers, body, timeoutMs)` — JSON/Buffer-body helper returning `{statusCode, headers, body}`.
- `startMockStreamService()` — builds the X11 mock service; returns `{X, serviceWin, getActiveChannel, getLiveStatusBlob, sendInFlightCorkedEvents, sendPostMigrationEvents}`.
- `runTest()` — steps 1–14 below; `.then` → `cleanup()` + exit 0, `.catch` → `cleanup()` + exit 1.
- `cleanup()` — SIGTERM/SIGKILL the lighter, SIGKILL Xvfb, `pkill -9 -f "xhtml-ff-"`, `rm -rf /tmp/xhtml-ff-*`, `fuser -k <HTTP_PORT>/tcp`.

The 14 steps: (1) Xvfb `:97` (honors `USE_XVFB`/`XVFB_DISPLAY`/existing `DISPLAY`); (2) spawn lighter with `XHTML_HEADLESS=1`, wait for HTTP ready; (3) start mock-stream-service; (4) `POST /api/card-session` → `oldCardWin`; (5) `POST /xblob/XBlobCreate` (book text, `X-Card-Window: oldCardWin`) → `bookBlobId`; (6) open `media.StreamJob` channel `txId=42` (`X-Channel-Control: SYN`) from `oldCardWin`, await pre-migration `ui.Progress` carrying `liveStatusBlob`; (7) `POST /xblob/XBlobSoftLink` so `oldCardWin` observes the live status blob; (8) `XHtmlCorkWindow(oldCardWin)` then emit in-flight `ui.Progress(50%, during-cork)` + `XBlobBroadcast(v2)` while corked; build and upload the migration snapshot blob (localStorage, DOM `#payload-input`, `heldBlobs:[bookBlobId]`, `softLinkedBlobs:[liveStatusBlobId]`, `openChannels:[{txId:42, intent:'media.StreamJob'}]`); (9) `POST /intent/xhtml/LiveMigrate` to `app: 'user-laptop:cool-xhtml-runtime'` with `X-Attached-Blob-Id` → `xhtml.LiveMigrateResponse{status:'ok', newCardWin}`; (10) `DELETE /api/card-session/<oldCardWin>` (phone closes the card); (11) `GET /blobs/<bookBlobId>` with `X-Card-Window: newCardWin` — blob must still be alive and content-identical; (12) WebSocket `ws://localhost:<port>/ws?cardWin=<newCardWin>&reattachTxIds=42` — must receive replayed corked frames (`during-cork`), post-migration `ui.Progress(100%, post-migration, disposition:final)`, and broadcasts v2+v3; (13) poll `GET /api/debug/xaudio` until the migrated card's Firefox posts `hydratedReport`; assert Firefox UA, `localStorage['ebook.currentChapter']==='3'`, `domInputs['#payload-input']` matches the snapshot, `heldBlobs` contains `bookBlobId`, `softLinkedBlobs` contains `liveStatusBlobId`; (14) poll until the launcher card (`appId:'cool-xhtml-runtime'`, `cardId:'index'`) hydrates; assert it discovered `cool-amp`, `cool-terminal`, `intent-test-card`; then `POST /intent/xhtml/LoadCard` (`cardApp:'cool-amp'`) → `xhtml.LoadCardResponse{status:'ok', cardWin}`.

## Dependencies

Imports:
- Node built-ins: `assert`, `child_process` (`spawn`, `execSync`), `http`, `path`.
- `ws` (from `package.json` deps) — the reattach WebSocket client in step 12.
- `x11-promises/x11-promises.js` (`require('../x11-promises/x11-promises')`): `x11.createClientWithPromises()` for the mock service's real X11 connection.
- `x11-promises/xintent.js` (`require('../x11-promises/xintent')`): `connectToRouter`, `createClientWindow`, `atoms` (`MATCHBOX_TOML`, `STRING`, `XINTENT_INTENT_V0`), `parseXIntentIntentV0`, `sendXIntentEventV0`, `XBlobCreate`, `XBlobBroadcast`, `XHtmlCorkWindow`, `widString`, `routerWin`.

Used by:
- `tests/run_all_tests.sh` (step 9 of 11).

## Notes

- Channel control words: the mock service keeps the stream open with `controlWord: 0`, and closes it post-migration with `controlWord: 2` (FIN) — the XChannel cork/redirect contract under test.
- The snapshot's `domState.inputs['#payload-input']` value is `'{"intent":"ui.Paste","migratedFromPhone":true}'` — the same shape a real phone card would leave in its form, proving DOM state round-trips through the snapshot blob into the new window's Firefox DOM.
- Multipart framing: streamed channel frames arrive as `multipart/mixed` parts delimited by `--MatchboxFrameBoundary...` headers then a JSON body; `parseMultipartFrames` handles both CRLF and LF separators and tolerates a plain-JSON chunk.
- Global hard timeout is 60 s (`GLOBAL_TIMEOUT_MS`); per-wait timeouts: HTTP ready 20 s, pre-migration frame 8 s, reattach window 10 s, hydration polls 15 s each (steps 13/14).
- Step 12's success condition is the core assertion: **both** corked in-flight events (`during-cork` progress, broadcast v2) **and** post-migration events (`post-migration` progress, broadcast v3) arrive on `newCardWin` — proving cork buffering + redirect + reattach replay all work.
- `stdio` for the lighter is `'inherit'` only when `DEBUG_LOGS` is set; everything else is `'ignore'` to keep harness output clean.
- Requires the monorepo's web card assets (`intent-test-card`, `cool-amp`, `cool-terminal`, `cool-xhtml-runtime`) and a Firefox binary for the headless runtime — this is the heaviest test in the suite.
