# cool-xhtml-runtime/matchbox.toml

## Purpose
TOML package-system (TPS) manifest for the `cool-xhtml-runtime` app: app metadata, its Web Card Launcher card, and the six intents that drive the runtime, each exec'd by `bun run index.js`.

## Role in the architecture
It registers the runtime on the bus so other hosts and cards can address it as `<host>:cool-xhtml-runtime` for card loading and live migration. The `exec` entries are what `cool-service-lighter`/`xbus-daemon` run when a `xhtml.LoadCard`/`*LiveMigrate`/`*MigrateCard`/`fs.Open` intent is routed to this app; the `[[cards]]`/`app.main` entries make the launcher page (`index.html`) the app's main UI. Note the service also writes an equivalent embedded manifest (`MATCHBOX_TOML_MANIFEST` in `index.js`, with a `[computer] host` section) to its own X11 window property at startup, which is the form `xbus-daemon` discovery actually reads.

## Key exports / API
Every entry:
- `[app]`
  - `id = "cool-xhtml-runtime"`
  - `name = "Cool XHTML Runtime"`
  - `description = "Desktop XHTML Card Runtime & Live Migration Receiver"`
- `[app.main]`
  - `type = "html"`
  - `card = "index"`
- `[[cards]]`
  - `id = "index"`
  - `path = "index.html"`
  - `title = "Cool XHTML Runtime — Web Card Launcher"`
- `[intents."xhtml.LoadCard"]` → `exec = "bun run index.js"`
- `[intents."xhtml.LiveMigrate"]` → `exec = "bun run index.js"`
- `[intents."sys.LiveMigrate"]` → `exec = "bun run index.js"`
- `[intents."xhtml.MigrateCard"]` → `exec = "bun run index.js"`
- `[intents."sys.MigrateCard"]` → `exec = "bun run index.js"`
- `[intents."fs.Open"]` → `exec = "bun run index.js"`

## Dependencies
- Imports: references sibling files `index.html` (launcher card) and `index.js` (all intent handlers).
- Used by: `cool-http-bridge/package-registry.js` (registry scan); `xbus-daemon` intent registry/dispatch (spawns the exec); exercised by `tests/test_xhtml_live_migrate.js`, `tests/test_cool_terminal_live_migrate.js`, `tests/test_atd_espresso_live_migrate.js` (which spawn `cool-xhtml-runtime/index.js` directly and target `user-laptop/user-desktop:cool-xhtml-runtime`).

## Notes
- All six intents exec the same script; `index.js` internally branches: `*MigrateCard` or a foreign `targetHost` runs the outgoing-migration flow, same-host `*LiveMigrate` runs the receiver flow, `xhtml.LoadCard`/`fs.Open` run the loader.
- The manifest has no `[computer]` host entry (the embedded one in `index.js` does), so this file is the local package description; the host-qualified identity comes from the window property at runtime.
- No `version` key in `[app]` here (unlike `cool-amp`/`cool-terminal`).
