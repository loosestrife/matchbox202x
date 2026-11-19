# send-intent.js

## Purpose
A minimal, self-contained demonstration script that opens a direct X11 connection, finds the XINTENT router window, and sends a single `ui.TextToSpeech` intent over the XINTENT_INTENT_V0 ClientMessage protocol — no HTTP, no arguments, no interactive setup.

## Role in the architecture
This is a leaf client / smoke-test entry point for the XINTENT direct-window IPC path. It sits at the bottom of the intent-sending stack: it uses the shared `x11-promises` wrappers rather than any higher-level bridge, so it is the cleanest in-repo example of the raw X11 intent frame exchange. It talks to the X session via the `x11` binding and to whichever process is advertising itself as the intent router (the XINTENT router / `xbus-daemon` side). It is not referenced by any other file in the repo — it is a standalone tool.

## Key exports / API
No exports. Single async entrypoint:
- `sendIntent()`: creates a client X11 connection and root window via `x11.createClientWithPromises()`, opens a client window titled `intent sender`, calls `connectToRouter(X, root)` to discover the router window, and if a router is found sends one XIntent V0 frame with `txId: 67` and payload `{ intent: 'ui.TextToSpeech', text: 'Direct window IPC works!', Accept: 'audio/wav' }`. Exits after a 100 ms `setTimeout`.
- If no router window is found it logs `no router` and returns without sending.

## Dependencies
- Imports: `./x11-promises/x11-promises` (the promise-wrapped X11 client) and `./x11-promises/xintent` (for `connectToRouter`, `createClientWindow`, `sendXIntentIntentV0`, and `atoms`).
- Used by: nothing (self-referencing only). Standalone CLI/demo.

## Notes
- Hardcoded `txId: 67`. Per the XChannelFrame protocol (see `polyfills.md`), a client's initial txId must be below 16777216 to avoid colliding with server-assigned channel numbers; 67 is well within that range.
- The `Accept: 'audio/wav'` field is an HTTP-style content negotiation hint embedded in the intent payload, telling the TTS service what media type the sender wants back.
- It terminates itself with `process.exit(0)` after a fixed 100 ms delay rather than awaiting a response — it does not verify the intent was delivered or processed.
- No error handling beyond `sendIntent().catch(console.error)` on the top-level promise.
