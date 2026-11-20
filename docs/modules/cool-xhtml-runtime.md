# cool-xhtml-runtime — Desktop XHTML Card Runtime & Live Migration Receiver

## Overview
`cool-xhtml-runtime` is the XINTENT-based desktop runtime that hosts web cards: it opens card HTML in Firefox (or geckodriver/WebDriver) on the local X11 display and is one of the three runtimes a card can live in (the others being the Flammenwerfer Android client and a peer `cool-xhtml-runtime` on another host, addressed as `host:cool-xhtml-runtime`). It is the receiver for live migration of running cards between hosts, handling the two-phase Begin → Migrate → Commit → Complete protocol, plus blob/channel NAT. It exposes six bus intents (all `exec = "bun run index.js"`) and ships a "Web Card Launcher" UI card as its main interface.

## Key files
- `cool-xhtml-runtime/matchbox.toml` — TPS manifest: app metadata, the `index` launcher card, and the six intents (`xhtml.LoadCard`, `xhtml.LiveMigrate`, `sys.LiveMigrate`, `xhtml.MigrateCard`, `sys.MigrateCard`, `fs.Open`), each exec'd by `bun run index.js`.
- `cool-xhtml-runtime/index.js` — the runtime itself: an X11 XINTENT client that handles load + live-migration intents, allocates bridge card sessions, launches Firefox/WebDriver, and maintains per-card NAT tables.
- `cool-xhtml-runtime/index.html` — the "Web Card Launcher" card: discovers card apps on the bus via `window.xintent.getTags()` and fires `xhtml.LoadCard` to open the chosen app.

## Architecture / how it works
It is a pure X client with no listening socket of its own; for every card it launches it allocates a card window on the local `cool-http-bridge` (`POST /api/card-session`, WS on `ws://localhost:<port>/ws`) and serves the card URL locally from the bridge (`http://localhost:<port>/apps/<cardApp>/<cardId>?cardWin=<hex>&cardId=...[&hydrateBlob=...]`). `index.js` branches internally on the incoming intent: `*MigrateCard` or a foreign `targetHost` runs the outgoing-migration flow, same-host `*LiveMigrate` runs the receiver flow, and `xhtml.LoadCard`/`fs.Open` run the loader. Live migration is two-phase (`sys.BeginLiveMigrate` → `sys.LiveMigrate` with `deferCommit: true` + state-blob snapshot → `sys.LiveMigrateCommit` with `heldBlobs`/`openChannels`/`natTables` → `sys.LiveMigrateComplete`), with the state snapshot stored as an XBlob and hydrated via the `?hydrateBlob=` URL param. It keeps per-card NAT tables (`blobNatTable`/`channelNatTable`) and, because XBlobs must be natted at bridges and in the runtime, records remaps and posts them back via `POST /api/card-nat`. At startup it also writes an embedded manifest (`MATCHBOX_TOML_MANIFEST`, with a `[computer] host` section) to its own X11 window property, which is the form `xbus-daemon` discovery actually reads.

## Run / build / test
- Run: `bun run index.js` from the module dir (this is what the intent `exec` entries invoke).
- Prereqs: a running `cool-http-bridge` on the bridge port (default 12345), an X11 display, and Firefox (`/usr/lib/firefox` or `/usr/bin/firefox`) or `geckodriver` for WebDriver mode.
- Env/ports: bridge HTTP/WS on `PORT || XINTENT_PORT || 12345`; browser display from `XHTML_DISPLAY || DISPLAY || :0`; geckodriver ports start at 14400+ (per-display); launching controlled by `XHTML_BROWSER_CMD`, `XHTML_HEADLESS`, `XHTML_WEBDRIVER`, `XHTML_WEBDRIVER_PORT`.
- Tests: spawned directly by `tests/test_xhtml_live_migrate.js`, `tests/test_cool_terminal_live_migrate.js`, and `tests/test_atd_espresso_live_migrate.js` (cwd `cool-xhtml-runtime/`), auto-launched by `cool-service-lighter`, targeting `user-laptop/user-desktop:cool-xhtml-runtime`.

## Dependencies
- Depends on: `cool-http-bridge` (card-session alloc, card URLs, WS NAT, snapshot); `x11-promises` (`x11-promises`, `xintent`); `server-tools` (`Logger`); `/matchbox202x.js` client lib (loaded by `index.html` for `window.xintent`/`window.xhtml`); external Firefox / geckodriver.
- Depended on by: `cool-service-lighter` / `xbus-daemon` (intent registry/dispatch, which spawn the exec); `cool-http-bridge` (registry scan); every other card and Flammenwerfer (via `window.xhtml.liveMigrate()` / `xhtml.LoadCard`); the live-migration tests above.

## Notes
- All six intents exec the same `index.js`; intent routing is decided inside the script, not in the manifest.
- `fs.Open` is also handled by the load path, so opening any app from a file picker lands in this runtime.
- The manifest has no `version` key and no `[computer]` host entry — host-qualified identity comes from the embedded manifest written to the window property at runtime.
- The launcher card's `localStorage` state (`xhtml.discoveredCards`, `xhtml.lastLoadedCard`, `xhtml.lastLoadedCardWin`) is what the live-migration tests inspect to verify the launcher hydrated correctly after migration.
- The two-phase migration protocol is documented in `polyfills.md`.
