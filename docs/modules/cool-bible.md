# cool-bible — XINTENT Bible-reference lookup service (Android PROCESS_TEXT demo)

## Overview
cool-bible is a matchbox XINTENT service (daemon, not an HTML card) that answers `ui.TextProcess` intents with formatted Bible verse text. It demonstrates the Android context-menu PROCESS_TEXT → XINTENT bridge: the Android bridge Flammenwerfer's PROCESS_TEXT action is bridged to the X session as an XINTENT intent, routed by xbus-daemon / cool-intent-router, and answered by this service's X11 client window. It has no HTML card (unlike cool-ebooks); the app identity is declared in `matchbox.toml`.

## Key files
- `cool-bible/index.js` — daemon entry point; X11 client that registers `ui.CoolBible` with the router and serves `ui.TextProcess` intents.
- `cool-bible/bible.js` — data layer; loads the `bible` data file, builds lookup tables, and parses Bible reference strings.
- `cool-bible/matchbox.toml` — TPS manifest (`[app]` id, `[intents."ui.TextProcess"]` invocation/exec), read at runtime and advertised as a window property.
- `cool-bible/bible` — the ~4.4 MB UTF-8 verse database (one line per verse, `[Book Chapter:Verse] text`, `¶` = paragraph start); it is the module's content source and a data file, not documented individually.

## Architecture / how it works
On load, `index.js` connects to the XINTENT router over X11 (`x11-promises` + `xintent`), creates a client window named `ui.CoolBible`, and writes its `matchbox.toml` into the `MATCHBOX_TOML` window property so the router/registry and admins can discover the intent at runtime. It listens for X11 ClientMessage event type 33 with `message_type === XINTENT_INTENT_V0`, parses each `ui.TextProcess` intent's `payload.text` as a Bible reference, and calls `bible.lookupReferenceFormatted` (which resolves book variants, chapter/verse ranges, verse-letter suffixes, and single-chapter books). The result is sent back as a `ui.TextProcessResponse` event (control word `xintent.FIN`, `disposition: 'final'`) to the originating router window on the original channel, so the response routes back to the phone/desktop sender. `bible.js` does all lookups in memory from the parsed data file, so verse retrieval is a table hit, not an I/O read, after startup.

## Run / build / test
- Launched by the service layer (e.g. cool-service-lighter) using the manifest's `exec = "bun index.js"`; run it manually with `bun cool-bible/index.js`.
- Prerequisites: a live X11 session (`$DISPLAY` via x11-promises) and the XINTENT router (xbus-daemon / cool-intent-router) running in the same session. No ports or env vars (`env = {}` in the manifest).
- Exits code 1 if the router window cannot be established or on fatal startup errors; per-intent errors are logged and swallowed so the daemon keeps serving.

## Dependencies
- Depends on: `x11-promises` (xintent + x11-promises client), `./bible.js`, the `cool-bible/bible` data file; launched under the matchbox202x service layer.
- Depended on by: cool-service-lighter / the XINTENT router that spawn X11-intent daemons per the `exec` entry; listed in the monorepo `modules` inventory.

## Notes
- Two latent bugs in `bible.js`: `parseReferenceString` contains a no-op `console.log["..."]` (property access, not a call), and `paraGen` references undefined `labeledVerse` (singular) instead of `labeledVerses`, so it throws a `ReferenceError` if ever called.
- `bible.js` prints the book list to stdout on require — any consumer's logs will include it.
- Data file location is `cool-bible/bible`, resolved via `__dirname`.
