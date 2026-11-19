# cool-bible/index.js

## Purpose
Daemon entry point for the cool-bible XINTENT service. It connects to the XINTENT router over X11, registers a client window, advertises its `matchbox.toml` manifest as a window property, and serves `ui.TextProcess` intents by looking up Bible references and returning the formatted text.

## Role in the architecture
Service side of the "Android context menu PROCESS_TEXT → xintent" demo described in `cool-bible/matchbox.toml`. Flammenwerfer (the Android bridge) or any XINTENT client sends a `ui.TextProcess` intent carrying a reference string in `payload.text`; the router (xbus-daemon / cool-intent-router, discovered via `connectToRouter`) delivers it as an `XINTENT_INTENT_V0` X11 ClientMessage; this daemon replies with a `ui.TextProcessResponse` event on the same channel. Launched per the `exec = "bun index.js"` entry in its manifest by the service layer (e.g. cool-service-lighter).

## Key exports / API
- No module exports; runs `startDaemon()` on load (Node shebang script).
- Intents handled: `ui.TextProcess` — reads `payload.text` as a Bible reference, calls `bible.lookupReferenceFormatted`, and sends back event `ui.TextProcessResponse` with `text` and `disposition: 'final'`, control word `xintent.FIN`.
- X11 setup: `x11.createClientWithPromises()` → `connectToRouter` → `createClientWindow(X, root, 'ui.CoolBible')`; interns atoms `MATCHBOX_TOML`, `STRING`, `UTF8_STRING`, `text/plain`; sets `MATCHBOX_TOML` window property from `cool-bible/matchbox.toml`.
- Event handling: listens for X11 event type 33 (ClientMessage) with `message_type === atoms.XINTENT_INTENT_V0`, parsed via `parseXIntentIntentV0(X, xintent.routerWin, ev)`.

## Dependencies
- Imports: Node `fs`; `../x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `sendXIntentEventV0`, `XBlobCreate`, `atoms`, `widString`); `../x11-promises/x11-promises` (`createClientWithPromises`); `./bible.js` (lookup API); reads `./matchbox.toml`.
- Used by: `cool-bible/matchbox.toml` (`exec = "bun index.js"` under `[intents."ui.TextProcess"]`); listed in `modules` (line 65).

## Notes
- Exits with code 1 if the router window cannot be established or on fatal startup errors; per-intent errors are logged and swallowed so the daemon keeps serving.
- The response is sent back to the originating router window (`xintent.routerWin`) on the original `channel`, so routing returns to the original sender (phone/desktop card) per XINTENT channel semantics.
- Depends on a live X11 session (`$DISPLAY` via x11-promises) and the XINTENT router running in the same session.
